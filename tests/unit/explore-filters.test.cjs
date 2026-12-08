const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { test } = require("node:test");
const compiled = ts.transpileModule(fs.readFileSync("src/lib/explore-filters.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const lib = {};
new Function("exports", compiled)(lib);

test("Explorar normaliza opções e não usa localização para indicar idiomas", () => {
  assert.deepEqual(lib.normalizeExploreFilters({ media: "constructor", language: "mine", period: "week", order: "recent" }),
    { media: "all", language: "mine", period: "week", order: "recent" });
  assert.deepEqual(lib.browserExploreLanguages(["es-419", "pt-PT", "es-ES", "fr-FR"]), ["es", "pt"]);
  assert.equal(lib.estimateExploreLanguage("Hoje fiz uma descoberta muito boa sobre design."), "pt");
  assert.equal(lib.estimateExploreLanguage("Today you can build working examples with this guide."), "en");
  assert.equal(lib.estimateExploreLanguage("Hoy estoy aquí porque me gusta mucho este trabajo."), "es");
  assert.equal(lib.estimateExploreLanguage("wow https://example.test/the-and-with @today"), "unknown");
});

test("Explorar combina período, idioma e mídia, sem buscar prévia arbitrária", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const post = { content: "Hoje fiz uma descoberta muito boa sobre design.", createdAt: "2026-12-05T12:00:00Z", imageUrl: "data:image/png;base64,AQ==" };
  const filters = { ...lib.defaultExploreFilters, media: "photo", language: "mine", period: "day" };
  assert.equal(lib.matchesExploreFilters(post, filters, ["pt"], now), true);
  assert.equal(lib.matchesExploreFilters(post, filters, ["en"], now), false);
  assert.equal(lib.matchesExploreFilters({...post, createdAt: "2026-12-05T11:59:59Z"}, filters, ["pt"], now), false);
  assert.equal(lib.matchesExploreFilters({...post, gifUrl: "https://example.test/a.gif"}, filters, ["pt"], now), false);
  assert.equal(lib.exploreThumbnail(post.imageUrl), post.imageUrl);
  assert.equal(lib.exploreThumbnail("/api/moderation/media/99a85e4c-291c-4846-b5a3-624ddbac9112"), "/api/moderation/media/99a85e4c-291c-4846-b5a3-624ddbac9112");
  for (const url of ["https://example.test/a.png", "data:image/svg+xml;base64,AQ==", "//example.test/x", "/api/moderation/media/x"]) {
    assert.equal(lib.exploreThumbnail(url), null);
  }
});

