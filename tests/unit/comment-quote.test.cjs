const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = ts.transpileModule(readFileSync("src/lib/comment-quote.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const api = {};
new Function("exports", source)(api);

test("permalinks use only the canonical post and optional comment", () => {
  const quote = api.normalizeCommentQuote({ postId: "post_valid", commentId: "reply_valid", secret: "discard" });
  assert.deepEqual(quote, { postId: "post_valid", commentId: "reply_valid" });
  assert.equal(api.commentQuoteHref(quote), "/app?post=post_valid&comment=reply_valid");
  assert.equal(api.commentQuoteHref(api.normalizeCommentQuote({ postId: "post_valid" })), "/app?post=post_valid");
  assert.equal(api.normalizeCommentQuote({ postId: "post_id&comment=other" }), null);
  assert.equal(api.normalizeCommentQuote({ postId: "post_id", commentId: "../bad" }), null);
});

test("does not resolve disconnected, blocked or restricted origins", () => {
  const post = { id: "topic", authorId: "author", vipOnly: false };
  const reply = { id: "reply", postId: "topic", authorId: "reply-author" };
  const quote = { postId: "topic", commentId: "reply" };
  const never = () => false;
  assert.equal(api.canShowCommentQuote(quote, "viewer", post, reply, never), true);
  assert.equal(api.canShowCommentQuote(quote, "viewer", post, null, never), false);
  assert.equal(api.canShowCommentQuote(quote, "viewer", post, { ...reply, postId: "another" }, never), false);
  assert.equal(api.canShowCommentQuote(quote, "viewer", { ...post, vipOnly: true }, reply, never), false);
  assert.equal(api.canShowCommentQuote(quote, "viewer", { ...post, communityId: "private-community" }, reply, never), false);
  assert.equal(api.canShowCommentQuote(quote, "viewer", post, reply, (_, author) => author === "author"), false);
  assert.equal(api.canShowCommentQuote(quote, "viewer", post, reply, (_, author) => author === "reply-author"), false);
  assert.equal(api.canShowCommentQuote(quote, null, post, reply, never), false);
  assert.equal(api.canShowCommentQuote({ postId: "topic" }, "viewer", post, undefined, never), true);
});
