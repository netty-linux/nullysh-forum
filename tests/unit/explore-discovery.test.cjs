const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { test } = require("node:test");
const compiled = ts.transpileModule(fs.readFileSync("src/lib/explore-discovery.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const lib = {};
new Function("exports", compiled)(lib);

test("hashtags are exact, normalized, optional, capped and never harvested from URL fragments", () => {
  const item = { title: "Estudo #DÉSIGN, #IA e #design", content: "https://example.test/#invisivel #Dev #quarto" };
  assert.deepEqual(lib.exploreTopics(item), ["design", "ia", "dev"]);
  assert.deepEqual(lib.exploreTopics({ content: "email@abc#inválida #importante" }), ["importante"]);
  assert.equal(lib.normalizeExploreTopic("constructor."), "");
});

test("Explore weights unique recent actors and separates public rising posts and new authors", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const at = (hours) => new Date(now - hours * 36e5).toISOString();
  const post = (id, authorId, fields = {}) => ({
    id, authorId, content: "Um projeto público de teste #Dev", likedBy: [], createdAt: at(6), ...fields,
  });
  const entries = [
    post("popular", "a", { likedBy: ["first", "second"] }),
    post("another", "a", { likedBy: ["first", "second"], createdAt: at(12) }),
    post("conversation", "b", { likedBy: ["third"] }),
    post("spam", "spam", { likedBy: ["spam", "spam", "one", "one", "blocked"] }),
    post("private", "v", { likedBy: ["first", "second"], vipOnly: true }),
    post("quote", "q", { likedBy: ["first", "second"], quotedComment: { postId: "popular" } }),
    post("talent", "c"),
    post("established", "z"),
    post("old", "z", { createdAt: at(24 * 40) }),
  ];
  const result = lib.buildExploreShelves({
    publicCatalog: entries, candidates: entries, now, ignoredActors: new Set(["blocked"]),
    comments: [
      { postId: "conversation", authorId: "fourth", createdAt: at(1) },
      { postId: "spam", authorId: "spam", createdAt: at(1) },
      { postId: "spam", authorId: "one", createdAt: at(1) },
      { postId: "spam", authorId: "random", createdAt: at(24 * 5) },
    ],
    reposts: [{ postId: "conversation", userId: "third", createdAt: at(1) }],
  });
  assert.deepEqual(result.trending.map((p) => p.id), ["conversation", "popular"]);
  assert.ok(result.talents.some((p) => p.id === "talent"));
  for (const id of ["established", "private", "quote", "popular"]) assert.ok(!result.talents.some((p) => p.id === id));
});
