const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(file, dependencies = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", js)(mod.exports, (name) => dependencies[name] ?? require(name));
  return mod.exports;
}

const rank = load("src/lib/feed-rank.ts");
const recommendation = load("src/lib/feed-recommendation.ts");
const { buildFeedEntries } = load("src/lib/feed-timeline.ts", { "@/lib/feed-rank": rank, "@/lib/feed-recommendation": recommendation });
const post = (id, authorId, day, likes = 0) => ({
  id, authorId, createdAt: `2026-01-${day}T00:00:00.000Z`, likes, comments: 0,
});
const now = Date.parse("2026-01-10T00:00:00.000Z");
const fixture = [
  post("old", "followed", "01", 5000),
  post("new", "followed", "03"),
  post("other", "unfollowed", "04"),
  post("blocked", "blocked-author", "04"),
];
const reposts = [
  { id: "allowed", postId: "other", userId: "followed", createdAt: "2026-01-05T00:00:00Z" },
  { id: "blocked", postId: "blocked", userId: "followed", createdAt: "2026-01-05T00:00:00Z" },
  { id: "unfollowed", postId: "new", userId: "unfollowed", createdAt: "2026-01-05T00:00:00Z" },
];
const canSee = (id) => id !== "blocked-author";

test("the following feed is chronological by post or repost event and honors blocks", () => {
  const entries = buildFeedEntries(fixture, reposts, canSee, now, {
    following: new Set(["followed"]),
  });
  assert.deepEqual(entries.map((item) => item.key), ["r-allowed", "p-new", "p-old"]);
});

test("hiding a recommendation removes originals and repeats without changing chronological following", () => {
  const entries = buildFeedEntries(fixture, reposts, canSee, now, {
    hidden: new Set(["other"]),
  });
  assert.equal(entries.some((item) => item.post.id === "other"), false);
  assert.equal(entries[0].key, "p-old");
  assert.equal(buildFeedEntries(fixture, reposts, canSee, now).some((item) => item.key === "r-allowed"), true);
});
test("an explicit follow only nudges equal recommendations and the chronological feed stays chronological", () => {
  const sameAge = [post("a", "unfollowed", "03"), post("z", "followed", "03")];
  assert.equal(buildFeedEntries(sameAge, [], canSee, now)[0].key, "p-a");
  assert.equal(buildFeedEntries(sameAge, [], canSee, now, {affinity: new Set(["followed"])} )[0].key, "p-z");
});
test("o feed Neon usa o mesmo ranking de posts e reposts do feed existente", () => {
  const { rankNeonPreviewFeed } = load("src/lib/neon-preview-rank.ts", { "@/lib/feed-rank": rank });
  const visible = [
    { ...fixture[0], comments: 35 },
    fixture[1],
    fixture[2],
    { ...post("recent", "unfollowed", "10"), createdAt: new Date(now - 60_000).toISOString() },
  ];
  const originalRows = visible.map((item) => ({
    id: item.id, entryId: item.id, createdAt: item.createdAt, entryCreatedAt: item.createdAt,
    likeCount: item.likes, commentCount: item.comments,
  }));
  const rows = [...originalRows, {
    ...originalRows[2], entryId: "repost:" + reposts[0].id, entryCreatedAt: reposts[0].createdAt,
  }];
  const expected = buildFeedEntries(visible, reposts.slice(0, 1), canSee, now)
    .map((entry) => entry.repostMeta ? "repost:" + entry.repostMeta.id : entry.post.id);

  assert.deepEqual(rankNeonPreviewFeed(rows, now).map((row) => row.entryId), expected);
  assert.equal(expected[0], "recent");
  assert.equal(expected[1], "old");
});
