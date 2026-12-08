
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

const ranks = load("src/lib/feed-rank.ts");
const topics = load("src/lib/feed-recommendation.ts");
const { buildFeedEntries } = load("src/lib/feed-timeline.ts", {
  "@/lib/feed-rank": ranks, "@/lib/feed-recommendation": topics,
});
const now = Date.parse("2026-01-10T00:00:00.000Z");
const post = (id, authorId, day, extra) => ({
  id, authorId, createdAt: "2026-01-" + day + "T00:00:00.000Z", likes: 0, comments: 0, likedBy: [], content: "",
  ...extra,
});
const canSee = (id) => id !== "blocked";
const prefs = (overrides = {}) => ({ userId: "me", followed: new Set(), ...overrides });

test("Para você reserves familiar and discovery slots; Seguindo stays chronological and cold start stays populated", () => {
  const all = [
    post("f1", "friend", "01"), post("f2", "friend", "03"), post("f3", "friend", "02"),
    post("d1", "discovery1", "10"), post("d2", "discovery2", "09"),
    post("b1", "blocked", "10"),
  ];
  const followed = new Set(["friend"]);
  const ranked = buildFeedEntries(all, [], canSee, now, { recommendations: prefs({ followed }) });
  assert.deepEqual(ranked.map(({ post }) => post.id), ["f2", "f3", "d1", "f1", "d2"]);
  assert.equal(ranked[0].recommendation.reason, "Você segue o perfil que publicou.");
  assert.match(ranked[2].recommendation.reason, /perfil que você ainda não segue/);
  assert.equal(buildFeedEntries(all, [], canSee, now, { recommendations: prefs() })[0].post.id, "d1");
  assert.deepEqual(
    buildFeedEntries(all, [], canSee, now, { following: followed }).map(({ post }) => post.id),
    ["f2", "f3", "f1"],
  );
});

test("reasons and mute use only real author tags, selected interests or distinct prior likes", () => {
  const a = post("a", "x", "01", { content: "Técnica #Moção_Gráfica" });
  const b = post("b", "y", "01", { content: "Aprendi #Moção_Gráfica também", likedBy: ["me"] });
  const c = post("c", "z", "01", { content: "https://nullysh.com/help#Moção_Gráfica" });
  const vip = post("vip", "z", "01", { content: "Privado #secreto", likedBy: ["me"], vipOnly: true });
  const secret = post("public", "q", "01", { content: "Público #secreto", likedBy: ["me"] });
  const all = [a, b, c, vip, secret];
  const get = (entries, id) => entries.find((entry) => entry.post.id === id)?.recommendation;
  const inferred = buildFeedEntries(all, [], canSee, now, { recommendations: prefs() });
  assert.match(get(inferred, "a").reason, /curtiu outro post/);
  assert.doesNotMatch(get(inferred, "b").reason, /curtiu outro post/);
  assert.doesNotMatch(get(inferred, "public").reason, /curtiu outro post/);
  assert.equal(get(inferred, "c").topic, undefined);
  assert.equal(get(inferred, "vip").topic, undefined);
  const explicit = buildFeedEntries(all, [], canSee, now, {
    recommendations: prefs({ interests: ["Moção gráfica"] }),
  });
  assert.match(get(explicit, "a").reason, /interesse do seu perfil/);
  assert.equal(get(explicit, "a").topic.key, "tag:mocaografica");
  const muted = buildFeedEntries(all, [], canSee, now, {
    recommendations: prefs({ mutedTopics: [{ key: "tag:mocaografica", label: "#Moção_Gráfica" }] }),
  }).map(({ post }) => post.id);
  assert.deepEqual(new Set(muted), new Set(["c", "vip", "public"]));
});

test("Menos disso downranks the chosen post, actor and same topic without removing the post", () => {
  const a = post("a", "a-author", "10", { content: "Inicial #motion" });
  const b = post("b", "a-author", "05", { content: "Segundo" });
  const c = post("c", "c-author", "05", { content: "Quarto #motion" });
  const d = post("d", "d-author", "05");
  const all = [a, b, c, d];
  assert.equal(buildFeedEntries(all, [], canSee, now, { recommendations: prefs() })[0].post.id, "a");
  const updated = buildFeedEntries(all, [], canSee, now, {
    recommendations: prefs({ reduced: [{ postId: "a", actorId: "a-author", topicKey: "tag:motion" }] }),
  });
  assert.deepEqual(updated.map(({ post }) => post.id), ["d", "b", "c", "a"]);
});

test("preferences persist per account and all three feedback actions can be reversed", () => {
  const previousStorage = globalThis.localStorage;
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  } });
  try {
    const { useFeedPreferences: store } = load("src/lib/feed-preferences.ts");
    const api = () => store.getState();
    api().hidePost("first", "a");
    assert.deepEqual(api().hidden.first, ["a"]);
    api().undo(api().latest);
    assert.deepEqual(api().hidden.first, []);
    api().reduceRecommendation("first", "b", "creator", "tag:motion");
    api().undo(api().latest);
    assert.deepEqual(api().reduced.first, []);
    api().muteTopic("first", "tag:motion", "#motion");
    api().undo(api().latest);
    assert.deepEqual(api().mutedTopics.first, []);
    api().muteTopic("first", "tag:motion", "#motion");
    api().muteTopic("second", "tag:video", "#video");
    const disk = JSON.parse(data.get("nullysh-feed-preferences")).state;
    assert.deepEqual(disk.mutedTopics.second, [{ key: "tag:video", label: "#video" }]);
    assert.equal(disk.latest, undefined);
    api().unmuteTopic("first", "tag:motion");
    assert.deepEqual(api().mutedTopics.first, []);
    assert.deepEqual(api().mutedTopics.second, [{ key: "tag:video", label: "#video" }]);
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: previousStorage });
  }
});
