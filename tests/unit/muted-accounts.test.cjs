const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");

function readModule() {
  const transpiled = ts.transpileModule(fs.readFileSync("src/lib/muted-accounts.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", transpiled)(exports, require);
  return exports;
}

test("contas silenciadas são validadas, isoladas e removíveis após recarregar", async () => {
  const key = "nullysh-muted-accounts";
  const stale = { version: 0, state: { byAccount: { "owner-one": ["owner-one", "target-one", "target-one", null, "x".repeat(129)], "owner-two": 11 } } };
  const memory = new Map([[key, JSON.stringify(stale)]]);
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (name) => memory.get(name) ?? null,
    setItem: (name, value) => memory.set(name, value),
    removeItem: (name) => memory.delete(name),
  } });
  try {
    const { useMutedAccounts, mutedAccountsFor, MAX_MUTED_ACCOUNTS } = readModule();
    const forAccount = (id) => mutedAccountsFor(useMutedAccounts.getState().byAccount, id);
    assert.deepEqual(forAccount("owner-one"), ["target-one"]);
    assert.deepEqual(forAccount("owner-two"), []);
    assert.equal(forAccount("constructor"), forAccount());
    const { mute, unmute } = useMutedAccounts.getState();
    assert.equal(mute("owner-one", "owner-one"), "invalid");
    assert.equal(mute("owner-one", "target-one"), "already");
    assert.equal(mute("owner-one", "target-two"), "muted");
    for (let i = 2; i < MAX_MUTED_ACCOUNTS; i++) assert.equal(mute("owner-one", "fixture-" + i), "muted");
    assert.equal(mute("owner-one", "too-many"), "limit");
    assert.equal(mute("owner-two", "target-three"), "muted");
    unmute("owner-one", "target-two");
    assert.equal(forAccount("owner-one").includes("target-two"), false);
    assert.deepEqual(forAccount("owner-two"), ["target-three"]);
    const restored = readModule();
    await restored.useMutedAccounts.persist.rehydrate();
    const hydrated = restored.useMutedAccounts.getState().byAccount;
    assert.equal(restored.mutedAccountsFor(hydrated, "owner-one").includes("target-two"), false);
    assert.deepEqual(restored.mutedAccountsFor(hydrated, "owner-two"), ["target-three"]);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

