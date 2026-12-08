const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { test } = require('node:test');

function fixture(data) {
  const saved = [];
  const client = { release() {}, async query(sql, args) {
    if (sql.includes('FOR UPDATE')) return { rowCount: 1 };
    if (sql.includes('coalesce(sum')) return { rows: [{ count: 0, bytes: 0 }] };
    if (sql.startsWith('INSERT INTO sandbox_feed.post_media')) saved.push(args);
    return { rows: [], rowCount: 0 };
  } };
  const pool = { connect: async () => client, query: async () => ({ rows: [{ allowed: true }] }) };
  const mod = { exports: {} };
  const mocks = {
    'server-only': {},
    '@/lib/server/media-moderation': { mediaResponseHeaders: { 'Cache-Control': 'private, no-store' } },
    '@/lib/server/hosted-media-settings': { readHostedMediaSettings: async () => ({ GIPHY_API_KEY: 'synthetic-test-key', NULLYSH_ENABLE_GIF_CATALOG: 'true' }) },
    './runtime': {}, './feed.mjs': {},
  };
  const code = ts.transpileModule(fs.readFileSync('src/lib/server/neon/post-media.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('exports', 'require', 'fetch', code)(mod.exports, name => {
    if (Object.hasOwn(mocks,name)) return mocks[name];
    throw new Error('Unexpected dependency: '+name);
  }, async url => {
    assert.equal(new URL(url).hostname, 'api.giphy.com');
    return { ok: true, json: async () => ({ data }) };
  });
  return { api: mod.exports, pool, saved };
}

test('GIF approval rechecks the official provider ID, rating and CDN before storing', async () => {
  const allowed = { id: 'synthetic', rating: 'g', images: { fixed_width: { webp: 'https://media2.giphy.com/media/synthetic/200w.webp' } } };
  for (const data of [ { ...allowed, rating: 'r' }, { ...allowed, id: 'another' },
    { ...allowed, images: { fixed_width: { webp: 'https://fake.invalid/media/synthetic/200w.webp' } } },
    { ...allowed, images: { fixed_width: { webp: 'https://media2.giphy.com@fake.invalid/media/synthetic/200w.webp' } } },
  ]) {
    const {api,pool,saved} = fixture(data);
    assert.equal((await api.approveHostedGif(pool,'account-one',{gifId:'giphy-synthetic',gifUrl:allowed.images.fixed_width.webp,rating:'g'})).status,503);
    assert.equal(saved.length,0);
  }
  const {api,pool,saved} = fixture(allowed);
  const response = await api.approveHostedGif(pool,'account-one',{gifId:'giphy-synthetic'});
  assert.equal(response.status,200);
  assert.match((await response.json()).attachmentId,/^[a-f0-9-]{36}$/);
  assert.equal(saved.length,1);
  assert.equal(saved[0][1],'account-one');
  assert.equal(saved[0][2],'catalog/giphy');
  assert.equal(saved[0][5],allowed.images.fixed_width.webp);
  assert.equal((await api.approveHostedGif(pool,'account-one',{gifId:'https://fake.invalid/image.gif'})).status,400);
});
