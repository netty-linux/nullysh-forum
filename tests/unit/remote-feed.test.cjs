
const ts = require("typescript");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const tick = () => new Promise(setImmediate);

function compile(file, mocks, globals = {}) {
  const mod = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function("exports", "require", "document", "window", "console", source)(
    mod.exports,
    (id) => Object.hasOwn(mocks, id) ? mocks[id] : require(id),
    globals.document,
    globals.window,
    globals.console ?? console,
  );
  return mod.exports;
}

const timestamp = "2026-06-10T12:00:00.123456+00:00";
const uuid = (i) => "5a146871-d450-4050-9100-" + String(i).padStart(12, "0");
const row = (i, content = "Sintético") => ({
  id: uuid(i), author_id: uuid(0), author_name: "Pessoa fictícia", author_avatar: "P",
  created_at: timestamp, content, liked_by: [], comments_count: 0,
});

test("remote post pages use a bounded keyset, keep timestamp ties stable, and distinguish error from exhaustion", async () => {
  const calls = [];
  const answers = [];
  const src = compile("src/lib/supabase/posts-service.ts", {
    "@/lib/post-image-moderation-client": {},
    "@/lib/comment-quote": compile("src/lib/comment-quote.ts", {}),
    "@/lib/gif-optimize": {},
    "@/lib/post-music": { normalizePostMusic: () => null },
    "@/lib/utils": {},
    "./config": { isSupabaseConfigured: () => true },
    "./client": { getSupabaseBrowser: () => ({
      from(table) {
        const call = { table, orders: [] };
        calls.push(call);
        const query = {
          select(select) { call.select = select; return query; },
          order(field, opts) { call.orders.push([field, opts.ascending]); return query; },
          limit(count) { call.limit = count; return query; },
          or(filter) { call.filter = filter; return query; },
          abortSignal(signal) { call.signal = signal; return query; },
          then(resolve, reject) { return Promise.resolve(answers.shift()).then(resolve, reject); },
        };
        return query;
      },
    }) },
  });
  const signal = new AbortController().signal;
  const records = Array.from({ length: 22 }, (_, i) => row(22 - i));
  answers.push({ data: records.slice(0, 21), error: null });
  const first = await src.fetchRemotePostPage(undefined, signal);
  assert.equal(first.posts.length, 20);
  assert.deepEqual(first.nextCursor, { createdAt: timestamp, id: uuid(3) });
  assert.equal(calls[0].limit, 21);
  assert.deepEqual(calls[0].orders, [["created_at", false], ["id", false]]);
  assert.equal(calls[0].signal, signal);
  answers.push({ data: null, error: { code: "PGRST200" } });
  answers.push({ data: records.slice(20), error: null });
  const second = await src.fetchRemotePostPage(first.nextCursor, signal);
  assert.deepEqual(second.posts.map((post) => post.id), [uuid(2), uuid(1)]);
  assert.equal(second.nextCursor, null);
  assert.equal(calls[1].filter, "created_at.lt." + timestamp + ",and(created_at.eq." + timestamp + ",id.lt." + uuid(3) + ")");
  assert.equal(calls[2].filter, calls[1].filter);
  assert.equal(calls[2].select, "*");
  answers.push({ data: null, error: { code: "NETWORK" } });
  await assert.rejects(src.fetchRemotePostPage(first.nextCursor, signal), /carregar/);
  assert.equal(calls.length, 4, "Network errors do not run the schema fallback");
  await assert.rejects(src.fetchRemotePostPage({ ...first.nextCursor, id: "invalid,value" }), /inválido/i);
  assert.equal(calls.length, 4, "Raw filters cannot receive arbitrary literals");
});

test("post bridge loads one head page, merges explicit older pages without reviving realtime deletes, and retries the same cursor", async () => {
  let cleanup;
  let page = "/";
  const calls = [], repostReads = [], events = new Map();
  const state = { posts: [{ id: "durable-cached", content: "offline" }], reposts: [] };
  const blank = { hasMoreRemotePosts: false, loadingRemotePosts: false, remotePostsError: false, loadMoreRemotePosts: async () => false };
  const ui = { ...blank };
  const upsert = (post) => {
    const existing = state.posts.findIndex((p) => p.id === post.id);
    if (existing === -1) state.posts.push(post);
    else state.posts[existing] = post;
  };
  Object.assign(state, {
    hydratePosts: (posts) => posts.forEach(upsert),
    hydrateReposts: (reposts) => state.reposts.push(...reposts),
    upsertPost: upsert, upsertComment: () => {},
    removePostById: (id) => { state.posts = state.posts.filter((post) => post.id !== id); },
  });
  const forum = Object.assign((pick) => pick(state), {
    getState: () => state,
    persist: { hasHydrated: () => true },
  });
  const channel = {
    on(_type, { event, table }, callback) { events.set(table + ":" + event, callback); return this; },
    subscribe(fn) { fn("SUBSCRIBED"); return this; },
  };
  const { PostsBridge } = compile("src/components/posts-bridge.tsx", {
    "@/lib/auth-store": { useAuthStore: (pick) => pick({ hydrated: true, currentUserId: "member" }) },
    "@/lib/forum-store": { useForumStore: forum },
    "@/lib/remote-feed-store": { emptyRemoteFeed: blank, useRemoteFeed: {
      getState: () => ui, setState: (patch) => Object.assign(ui, patch),
    } },
    "@/lib/supabase/client": { getSupabaseBrowser: () => ({ channel: () => channel, removeChannel() {} }) },
    "@/lib/supabase/config": { isSupabaseConfigured: () => true },
    "@/lib/supabase/posts-service": {
      fetchRemotePostPage: (cursor, signal) => new Promise((resolve, reject) => calls.push({ cursor, signal, resolve, reject })),
      fetchRemoteReposts: async (ids) => { repostReads.push(ids); return []; },
      mapPostRow: (record) => record,
    },
    "next/navigation": { usePathname: () => page },
    react: { useEffect(fn) { cleanup = fn(); } },
    "react/jsx-runtime": { jsx(type, props) { if (typeof type === "function") type(props); }, jsxs() {} },
  }, {
    document: { addEventListener() {}, removeEventListener() {} },
    window: { setInterval() { return 1; }, clearInterval() {} },
    console: { warn() {} },
  });
  PostsBridge({ children: null });
  await tick();
  assert.equal(calls.length, 0, "Homepage never fetches the forum");
  page = "/app";
  PostsBridge({ children: null });
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(ui.loadingRemotePosts, true);
  const tail = { createdAt: timestamp, id: uuid(6) };
  calls[0].resolve({ posts: [row(6)], nextCursor: tail });
  await tick();
  assert.equal(ui.hasMoreRemotePosts, true);
  assert.deepEqual(repostReads, [[uuid(6)]]);
  const first = ui.loadMoreRemotePosts();
  const joined = ui.loadMoreRemotePosts();
  assert.equal(first, joined, "Repeated taps share the page request");
  await tick();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].cursor, tail);
  calls[1].reject(new Error("offline"));
  assert.equal(await first, false);
  assert.equal(ui.remotePostsError, true);
  assert.ok(state.posts.some((post) => post.id === "durable-cached"));
  const retry = ui.loadMoreRemotePosts();
  await tick();
  assert.deepEqual(calls[2].cursor, tail);
  events.get("posts:DELETE")({ old: { id: uuid(3) } });
  events.get("posts:UPDATE")({ new: row(4, "Atualizado em tempo real") });
  calls[2].resolve({ posts: [row(4), row(3), row(2)], nextCursor: null });
  assert.equal(await retry, true);
  assert.equal(ui.remotePostsError, false);
  assert.equal(ui.hasMoreRemotePosts, false);
  assert.equal(state.posts.find((post) => post.id === uuid(4)).content, "Atualizado em tempo real");
  assert.ok(!state.posts.find((post) => post.id === uuid(3)));
  assert.deepEqual(repostReads.at(-1), [uuid(4), uuid(2)]);
  cleanup();
  assert.equal(await ui.loadMoreRemotePosts(), false);
});
