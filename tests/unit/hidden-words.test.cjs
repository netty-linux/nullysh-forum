const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function loadHiddenWords() {
  const mod = { exports: {} };
  const js = ts.transpileModule(readFileSync("src/lib/hidden-words.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", js)(mod.exports, require);
  return mod.exports;
}

const { makeHiddenWordsMatcher, normalizeHiddenWordsText, MAX_HIDDEN_WORDS, MAX_HIDDEN_WORD_LENGTH,
  hiddenWordsFor, EMPTY_HIDDEN_WORDS } = loadHiddenWords();

test("hidden words are accent-insensitive and match whole words or phrases within one field", () => {
  const matches = makeHiddenWordsMatcher(["Café", "oferta relâmpago", "^", "a".repeat(MAX_HIDDEN_WORD_LENGTH + 1)]);
  assert.equal(normalizeHiddenWordsText("CAFÉ\u0301!"), "cafe");
  assert.equal(matches({ title: "Mais um CAFÉ." }), true);
  assert.equal(matches({ content: "Uma OFERTA-relampago acaba hoje." }), true);
  assert.equal(matches({ title: "oferta", content: "relâmpago" }), false);
  assert.equal(matches({ title: "Cafeteria", content: "Uma oferta de relâmpago" }), false);
  assert.equal(matches({ title: "^", content: "a".repeat(MAX_HIDDEN_WORD_LENGTH + 1) }), false);
  assert.equal(makeHiddenWordsMatcher([])({ content: "cafe" }), false);
});

test("bounded browser preferences persist, validate stored input, and never leak into a second account", async () => {
  const key = "nullysh-hidden-words";
  const backing = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (name) => backing.get(name) ?? null,
    setItem: (name, value) => backing.set(name, value),
    removeItem: (name) => backing.delete(name),
  } });
  try {
    backing.set(key, JSON.stringify({
      state: { byAccount: { "account-a": [null, " Café ", "CAFE", "x".repeat(61), "   "], "account-b": false } },
      version: 0,
    }));
    const { useHiddenWords } = loadHiddenWords();
    const account = (id) => hiddenWordsFor(useHiddenWords.getState().byAccount, id);
    const { add, remove } = useHiddenWords.getState();
    assert.deepEqual(account("account-a"), ["Café"]);
    assert.equal(account("account-b"), EMPTY_HIDDEN_WORDS);
    assert.equal(account(undefined), EMPTY_HIDDEN_WORDS);
    assert.equal(account("constructor"), EMPTY_HIDDEN_WORDS);
    assert.equal(add("account-a", "CAFE"), "duplicate");
    assert.equal(add("account-a", "!"), "invalid");
    assert.equal(add("account-a", "x".repeat(MAX_HIDDEN_WORD_LENGTH + 1)), "invalid");
    for (let value = 1; value < MAX_HIDDEN_WORDS; value++) assert.equal(add("account-a", "palavra " + value), "added");
    assert.equal(add("account-a", "uma a mais"), "limit");
    assert.equal(add("account-b", "vento"), "added");
    remove("account-a", "Café");
    assert.deepEqual(account("account-b"), ["vento"]);
    const { useHiddenWords: restored } = loadHiddenWords();
    await restored.persist.rehydrate();
    assert.equal(hiddenWordsFor(restored.getState().byAccount, "account-a").includes("Café"), false);
    assert.deepEqual(hiddenWordsFor(restored.getState().byAccount, "account-b"), ["vento"]);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});
