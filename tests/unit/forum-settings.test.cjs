const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(path) {
  const result = {};
  const js = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", js)(result, (id) => id === "./forum-settings-model" ? load("src/lib/forum-settings-model.ts") : require(id));
  return result;
}

const settingsModule = () => load("src/lib/forum-settings.ts");

test("notification preferences preserve categories outside the local controls and silence only popup delivery", () => {
  const { normalizeForumSettings, insideQuietHours, showForumNotificationPopup, visibleForumNotification } = settingsModule();
  const settings = normalizeForumSettings({ notifications: { like: false }, quietHours: { enabled: true, start: "22:00", end: "08:00" } });
  const local = (hour, minute = 0) => new Date(2026, 0, 2, hour, minute);
  assert.equal(insideQuietHours(settings, local(21, 59)), false);
  assert.equal(insideQuietHours(settings, local(22)), true);
  assert.equal(insideQuietHours(settings, local(7, 59)), true);
  assert.equal(insideQuietHours(settings, local(8)), false);
  assert.equal(visibleForumNotification(settings, "comment"), true);
  assert.equal(showForumNotificationPopup(settings, "comment", local(23)), false);
  assert.equal(showForumNotificationPopup(settings, "comment", local(9)), true);
  assert.equal(showForumNotificationPopup(settings, "like", local(9)), false);
  assert.equal(visibleForumNotification(settings, "unknown"), true);
  const daytime = normalizeForumSettings({ quietHours: { enabled: true, start: "13:15", end: "15:05" } });
  assert.equal(insideQuietHours(daytime, local(13, 15)), true);
  assert.equal(insideQuietHours(daytime, local(15, 5)), false);
  const identical = normalizeForumSettings({ quietHours: { enabled: true, start: "18:45", end: "18:45" } });
  assert.equal(insideQuietHours(identical, local(18, 45)), false);
});

test("settings validate stored values and persist separately for different profiles", async () => {
  const key = "nullysh-forum-settings";
  const storage = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  } });
  try {
    storage.set(key, JSON.stringify({ version: 0, state: { byAccount: {
      alice: { exploreLanguages: ["pt", "constructor", "pt", "en"], defaultFeed: "for-you", quietHours: { start: "55:99" } },
    } } }));
    const { useForumSettings, forumSettingsFor } = settingsModule();
    const forUser = (id) => forumSettingsFor(useForumSettings.getState().byAccount, id);
    assert.deepEqual(forUser("alice").exploreLanguages, ["pt", "en"]);
    assert.equal(forUser("alice").quietHours.start, "22:00");
    assert.equal(forUser("bob").autoplayGifs, true);
    const { update } = useForumSettings.getState();
    update("alice", () => ({ defaultFeed: "following", autoplayGifs: false, reducedMotion: true }));
    update("bob", ({ notifications }) => ({ notifications: { ...notifications, repost: false } }));
    const restore = settingsModule().useForumSettings;
    await restore.persist.rehydrate();
    const persistedFor = (id) => forumSettingsFor(restore.getState().byAccount, id);
    assert.equal(persistedFor("alice").defaultFeed, "following");
    assert.equal(persistedFor("alice").autoplayGifs, false);
    assert.equal(persistedFor("alice").reducedMotion, true);
    assert.equal(persistedFor("alice").notifications.repost, true);
    assert.equal(persistedFor("bob").notifications.repost, false);
    assert.equal(persistedFor("bob").autoplayGifs, true);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

test("system theme resolves on the current preference and applies on the forum only before first paint", () => {
  const { parseForumTheme, resolveForumTheme, FORUM_THEME_BOOTSTRAP } = load("src/lib/forum-theme.ts");
  assert.equal(parseForumTheme("unknown"), "dark");
  assert.equal(resolveForumTheme("system", true), "dark");
  assert.equal(resolveForumTheme("system", false), "light");
  const run = (pathname, value, matches) => {
    const element = { dataset: {}, classList: { toggle() {} } };
    new Function("location", "localStorage", "matchMedia", "document", FORUM_THEME_BOOTSTRAP)(
      { pathname }, { getItem: () => value }, () => ({ matches }), { documentElement: element },
    );
    return element.dataset;
  };
  assert.deepEqual(run("/app/settings", "system", false), { theme: "light", forumTheme: "light" });
  assert.deepEqual(run("/app/settings", "system", true), { theme: "dark", forumTheme: "dark" });
  assert.deepEqual(run("/app", "light", true), { theme: "light", forumTheme: "light" });
  assert.deepEqual(run("/", "light", false), {});
});
