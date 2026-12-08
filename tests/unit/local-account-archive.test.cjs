const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");
const code = ts.transpileModule(fs.readFileSync("src/lib/local-account-archive.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const lib = {};
new Function("exports", code)(lib);

test("archive exports only the owner's allowlisted data; never other users, media or auth metadata", () => {
  const at = "2026-12-06T00:00:00.000Z";
  const archive = lib.buildLocalAccountArchive({
    user: { id: "local-member", name: "Nome de teste", username: "local_test", bio: "Minha bio", createdAt: at,
      email: "intentionally-omitted@example.test", password: "SUPER-SECRET", token: "NEVER-PUBLISH-TOKEN",
      links: [{ url: "https://secret-link.test" }], avatarUrl: "data:image/png;base64,AVATAR" },
    posts: [
      { id: "post_any", authorId: "local-member", title: "Meu post", content: "Texto da publicação data:image/png;base64,RAWPAYLOAD",
        createdAt: at, imageUrl: "data:image/png;base64,POSTMEDIA", likedBy: ["unrelated-person"], quotedComment: { postId: "other-person-post" } },
      { id: "not-mine", authorId: "different", content: "OTHER PRIVATE POST" },
    ],
    comments: [
      { id: "comment_mine", authorId: "local-member", postId: "private-root-id", parentId: "hidden-parent-id", content: "Meu comentário blob:https://local.test/embedded", createdAt: at },
      { id: "not-mine-either", authorId: "different", content: "OTHER PRIVATE COMMENT" },
    ],
    reports: [
      { id: "mine", reporterId: "local-member", reason: "spam", createdAt: at, postId: "REPORTED-PRIVATE-ID", note: "REPORT NOTE" },
      { id: "outside", reporterId: "different", reason: "other", createdAt: at, note: "ANOTHER PERSON'S REPORT" },
    ],
  }, at);
  assert.deepEqual(archive.profile, { name: "Nome de teste", username: "local_test", bio: "Minha bio", createdAt: at, updatedAt: undefined });
  assert.deepEqual(archive.posts, [{ id: "post_any", title: "Meu post", content: "Texto da publicação [anexo local omitido]", createdAt: at }]);
  assert.deepEqual(archive.comments, [{ id: "comment_mine", content: "Meu comentário [anexo local omitido]", createdAt: at }]);
  assert.deepEqual(archive.reports, [{ reason: "spam", createdAt: at }]);
  assert.doesNotMatch(JSON.stringify(archive), /@example.test|SUPER-SECRET|NEVER-PUBLISH-TOKEN|secret-link|image\/png|embedded|other-person|private-root|hidden-parent|REPORT NOTE|OTHER PRIVATE|unrelated-person|REPORTED-PRIVATE-ID|ANOTHER PERSON/);
  assert.throws(() => lib.buildLocalAccountArchive({ user: {}, posts: [], comments: [], reports: [] }, at));
});

test("report history omits malformed entries, quotes and other accounts, newest first", () => {
  const report = (id, reporterId, createdAt, reason = "abuse") =>
    ({ id, reporterId, reason, createdAt, postId: "hidden", note: "private", reporterName: "name" });
  const rows = [
    report("first", "local", "2026-12-05T00:00:00Z"),
    report("invalid date", "local", "date"),
    report("later", "local", "2026-12-06T00:00:00Z", "spam"),
    report("other", "other", "2026-12-07T00:00:00Z"),
    report("unknown", "local", "2026-12-08T00:00:00Z", "unknown"),
  ];
  assert.deepEqual(lib.ownLocalReportHistory("local", rows), [
    { id: "later", reason: "spam", createdAt: "2026-12-06T00:00:00.000Z" },
    { id: "first", reason: "abuse", createdAt: "2026-12-05T00:00:00.000Z" },
  ]);
  assert.deepEqual(lib.ownLocalReportHistory("", rows), []);
});

