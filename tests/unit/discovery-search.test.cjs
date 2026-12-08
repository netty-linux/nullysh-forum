const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");

const { outputText } = ts.transpileModule(
  readFileSync("src/lib/discovery-search.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
);
const discovery = {};
new Function("exports", outputText)(discovery);

test("search ignores accents and case, matches whole query terms and accepts @ handles", () => {
  const terms = discovery.searchTerms("  @JÓão Scripts ");
  assert.deepEqual(terms, ["joao","scripts"]);
  assert.equal(discovery.includesTerms("João faz scripts.", terms), true);
  assert.equal(discovery.includesTerms("João faz artigos.", terms), false);
});

test("tool discovery uses only public-safe web links from the supplied posts", () => {
  const rows = discovery.indexSharedLinks([
    { id: "a", authorName: "Pessoa", title: "Editor para criadores", content: "Veja https://www.example.com/editor#intro." },
    { id: "b", authorName: "Outro", content: "[Editor](https://www.example.com/editor#footer). Sem creds: https://usuario:senha@example.net/private." },
    { id: "c", authorName: "Pessoa", content: "Bom para áudio: https://example.org/ (sem javascript:alert(1))." },
    { id: "d", authorName: "Pessoa", content: "Somente imagem", imageUrl: "https://example.net/not-a-tool" },
  ]);
  assert.deepEqual(rows.map((row) => [row.host, row.postId]), [["example.com","a"], ["example.org","c"]]);
  assert.equal(rows[0].href, "https://www.example.com/editor#intro");
  assert.equal(rows[0].context, "Editor para criadores");
  assert.ok(rows[1].context.startsWith("Bom para áudio"));
});
