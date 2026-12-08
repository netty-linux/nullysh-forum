const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, imports = {}) {
  const compiled = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../../", file), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const result = { exports: {} };
  new Function("module", "exports", "require", compiled)(result, result.exports, (name) => imports[name]);
  return result.exports;
}
const moderation = load("src/lib/server/media-moderation.ts");
const { writeProfileMedia } = load("src/lib/server/neon/profile-media.ts", {
  "@/lib/server/media-moderation": moderation,
});
const endpoint = "https://nullysh.invalid/api/neon-preview/account/media/avatar";
const emptyStream = () => new ReadableStream({ start(controller) { controller.close(); } });

test("explicit removal works with the empty body stream exposed by Workers", async () => {
  const queries = [];
  const pool = { query: async (...args) => { queries.push(args); return { rowCount: 1 }; } };
  const request = new Request(endpoint, { method: "POST", duplex: "half", body: emptyStream(),
    headers: { "X-Nullysh-Media-Action": "remove" } });
  assert.ok(request.body);
  assert.equal(await writeProfileMedia(pool, "owner", "avatar", request), 204);
  assert.match(queries[0][0], /DELETE FROM sandbox_feed.profile_media/);
  assert.deepEqual(queries[0][1], ["owner", "avatar"]);
});

test("an empty or malformed upload never removes the current image", async () => {
  const pool = { query: async () => assert.fail("invalid upload must not write") };
  for (const request of [
    new Request(endpoint, { method: "POST" }),
    new Request(endpoint, { method: "POST", duplex: "half", body: emptyStream() }),
    new Request(endpoint, { method: "POST", headers: { "Content-Type": "image/png" }, body: "invalid" }),
  ]) assert.equal(await writeProfileMedia(pool, "owner", "avatar", request), 415);
});

test("a valid image still replaces only the owner's selected image", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGNQarL5jw8zjAwFAHl7d8GmHYGfAAAAAElFTkSuQmCC", "base64");
  const pool = { query: async (sql, args) => {
    assert.match(sql, /INSERT INTO sandbox_feed.profile_media/);
    assert.deepEqual(args, ["owner", "banner", "image/png", png]);
    return { rowCount: 1 };
  } };
  assert.equal(await writeProfileMedia(pool, "owner", "banner", new Request(endpoint, {
    method: "POST", headers: { "Content-Type": "image/png" }, body: png,
  })), 204);
});
