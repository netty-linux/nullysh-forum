const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");

const helper = { exports: {} };
const source = fs.readFileSync("src/lib/notification-inbox.ts", "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
new Function("exports", outputText)(helper.exports);
const { buildNotificationInbox, safeNotificationHref } = helper.exports;

const item = (id, overrides = {}) => ({
  id, userId: "tester", type: "like", href: "/app?post=um-ou-dois", title: "Nova curtida",
  body: "", createdAt: "2026-01-02T16:00:00Z", read: false, ...overrides,
});
const today = Date.parse("2026-01-02T00:00:00Z");

test("agrupa só as curtidas do mesmo post e preserva IDs não lidos", () => {
  const old = item("old", { href: "/app/?post=um%2Dou-dois", read: true, createdAt: "2026-01-01T10:00:00Z" });
  const unread = item("latest");
  const commentLike = item("comment-like", { href: "/app?post=um-ou-dois&comment=outra-coisa" });
  const separateAccount = item("other-user", { userId: "other-user" });
  const otherPost = item("other-post", { href: "/app?post=outro" });
  const invalid = item("invalid", { href: "https://external.invalid/app?post=um-ou-dois" });
  const inbox = buildNotificationInbox([old, unread, commentLike, separateAccount, otherPost, invalid], { limit: 24, today });
  const rows = inbox.groups.flatMap(({ items }) => items);
  assert.equal(rows.length, 5);
  const row = rows.find((r) => r.item.id === "latest");
  assert.equal(row.groupedCount, 2);
  assert.deepEqual(row.unreadIds, ["latest"]);
  assert.equal(row.canonicalHref, "/app?post=um-ou-dois");
  assert.equal(rows.find((r) => r.item.id === "comment-like").canonicalHref, undefined);
  assert.equal(rows.find((r) => r.item.id === "invalid").canonicalHref, undefined);
  assert.equal(safeNotificationHref("/app?post=one&comment=two"), "/app?post=one&comment=two");
  assert.equal(safeNotificationHref("/app/../../escape"), undefined);
  assert.equal(safeNotificationHref("/app\\evil"), undefined);
  const unreadRows = buildNotificationInbox([unread], { limit: 1, today });
  assert.equal(unreadRows.groups[0].items[0].groupedCount, 1);
  assert.equal(unreadRows.hasMore, false);
});

test("resposta não lida vem primeiro e o limite conta as linhas agrupadas", () => {
  const reply = item("thread-reply", { type: "comment", title: "Nova resposta", href: "/app?post=one&comment=reply", createdAt: "2025-12-20T16:00:00Z" });
  const comment = item("thread-start", { type: "comment", title: "Novo comentário", href: "/app?post=one&comment=new" });
  const readReply = item("read-reply", { ...reply, id: "read-reply", read: true });
  const likes = Array.from({ length: 30 }, (_, i) => item("like-" + i));
  const inbox = buildNotificationInbox([...likes, comment, readReply, reply], { limit: 3, today });
  assert.deepEqual(inbox.groups.map((g) => g.label), ["Conversas", "Hoje"]);
  assert.deepEqual(inbox.groups[0].items.map((r) => r.item.id), ["thread-reply", "thread-start"]);
  assert.equal(inbox.groups[1].items[0].groupedCount, 30);
  assert.equal(inbox.hasMore, true);
  const full = buildNotificationInbox([...likes, comment, readReply, reply], { limit: 4, today });
  assert.equal(full.hasMore, false);
  assert.equal(full.groups[2].items[0].item.id, "read-reply");
});


test("timeline separa o histórico pelo dia e preserva atores em curtidas agrupadas", () => {
  const boundary = new Date(2026, 0, 15).getTime();
  const dated = (id, days, fields = {}) => item(id, { type: "comment", createdAt: new Date(boundary - days * 86400000 + 1000).toISOString(), ...fields });
  const data = [dated("old", 35), dated("month", 12), dated("week", 3),
    dated("today", 0, { type: "like", actorId: "a", actorName: "Ana" }),
    dated("today2", 0, { type: "like", actorId: "b", actorName: "Bia" }),
  ];
  const result = buildNotificationInbox(data, { today: boundary, limit: 12, timeline: true });
  assert.deepEqual(result.groups.map((entry) => entry.label), ["Hoje", "Esta semana", "Este mês", "Anteriores"]);
  assert.deepEqual(result.groups[0].items[0].actors, [{ id: "a", name: "Ana" }, { id: "b", name: "Bia" }]);
  assert.equal(result.groups[0].items[0].groupedCount, 2);
});
