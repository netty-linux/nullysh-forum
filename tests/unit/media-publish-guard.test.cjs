const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { test } = require("node:test");

function compile(path, mocks, fetch, env = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", "fetch", "process", js)(
    mod.exports, (key) => Object.hasOwn(mocks, key) ? mocks[key] : require(key), fetch, { env },
  );
  return mod.exports;
}
const fixture = "data:image/png;base64,iVBORw0KGgo=";
const verified = "/api/moderation/media/99a85e4c-291c-4846-b5a3-624ddbac9112";

test("publication never accepts an arbitrary image address or a forged moderation response", async () => {
  const hits = [];
  let response = { status: 200, data: { ok: true, imageUrl: verified } };
  const api = compile("src/lib/post-image-moderation-client.ts", {}, async (url, options) => {
    hits.push({ url, options });
    if (url === fixture) return { ok: true, blob: async () => new Blob(["fixture"], { type: "image/png" }) };
    return { ok: response.status === 200, json: async () => response.data };
  });
  assert.equal((await api.requestModeratedPostImage("https://fake.invalid/no-access", "test")).ok, false);
  assert.equal((await api.requestModeratedPostImage(fixture, undefined)).ok, false);
  assert.equal(hits.length, 0);
  assert.deepEqual(await api.requestModeratedPostImage(fixture, "test"), { ok: true, imageUrl: verified });
  assert.equal(hits[1].url, "/api/moderation/media");
  assert.equal(hits[1].options.headers.Authorization, "Bearer test");
  assert.equal(hits[1].options.body.type, "image/png");
  response = { status: 422, data: { ok: false, error: "Imagem não aprovada." } };
  assert.deepEqual(await api.requestModeratedPostImage(fixture, "test"), { ok: false, error: "Imagem não aprovada." });
  response = { status: 200, data: { ok: true, imageUrl: "https://fake.invalid/forged" } };
  assert.equal((await api.requestModeratedPostImage(fixture, "test")).ok, false);
});

test("GIF catalog rejects unrated or non-G items without consulting a proxy", async () => {
  const calls = [];
  const avatar = { fixed_width: { url: "https://media2.giphy.com/media/fake/200w.gif", width: "200", height: "120" } };
  const item = (id, rating, images = avatar) => ({ id, rating, images, title: "synthetic" });
  let settings = { GIPHY_API_KEY: "test" };
  const mocks = {
    "next/server": { NextResponse: { json: (data, options) => ({ data, status: options?.status ?? 200 }) } },
    "@/lib/server/hosted-media-settings": { readHostedMediaSettings: async () => settings },
  };
  const fetch = async (url) => {
    calls.push(new URL(url));
    return { ok: true, json: async () => ({ data: [
      item("good", "g"), item("bad", "r"), item("unknown", undefined),
      item("notcdn", "g", {fixed_width: {url: "https://fake.invalid/image.gif"}}),
    ] }) };
  };
  const api = compile("src/app/api/gifs/route.ts", mocks, fetch, { NODE_ENV: "development", GIPHY_API_KEY: "test" });
  const req = { nextUrl: new URL("http://localhost/api/gifs?q=synthetic&limit=8") };
  const result = await api.GET(req);
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.gifs.map((gif) => gif.id), ["giphy-good"]);
  assert.equal(calls[0].hostname, "api.giphy.com");
  assert.equal(calls[0].searchParams.get("rating"), "g");
  const production = compile("src/app/api/gifs/route.ts", mocks, fetch, { NODE_ENV: "production", GIPHY_API_KEY: "test" });
  assert.equal((await production.GET(req)).status, 503);
  assert.equal(calls.length, 1);
  settings = { GIPHY_API_KEY: "worker-secret", NULLYSH_ENABLE_GIF_CATALOG: "true" };
  const enabled = await production.GET(req);
  assert.equal(enabled.status, 200);
  assert.deepEqual(enabled.data.gifs.map((gif) => gif.id), ["giphy-good"]);
  assert.equal(calls[1].searchParams.get("api_key"), "worker-secret");
  settings = { NULLYSH_ENABLE_GIF_CATALOG: "true" };
  assert.equal((await production.GET(req)).status, 503);
  assert.equal(calls.length, 2);
});
