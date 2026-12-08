const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");

function compile(file, mocks, globals = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function("exports", "require", "window", outputText)(
    exports,
    (id) => Object.hasOwn(mocks, id) ? mocks[id] : require(id),
    globals.window
  );
  return exports;
}

test("public profile queries never request or preserve account e-mails", async () => {
  const calls = [];
  const row = { id: "1", name: "Example Creator", email: "private-mail@example.test" };
  const client = {
    from(table) {
      const call = { table };
      calls.push(call);
      return {
        select(fields) { call.fields = fields.split(","); return this; },
        eq(field, value) { call.filter = [field, value]; return this; },
        maybeSingle() { return Promise.resolve({ data: row }); },
        order() { return Promise.resolve({ data: [row] }); },
      };
    },
  };
  const { fetchProfileById, fetchAllProfiles, fetchOwnProfile } = compile(
    "src/lib/supabase/auth-service.ts",
    {
      "@/lib/utils": { normalizeUsername: (s) => s.toLowerCase().replaceAll(" ", "_") },
      "./client": { getSupabaseBrowser: () => client },
      "./mappers": { profileRowToUser: ({ id, username, email }) => ({ id, username, email }) },
      "./storage": {},
    }
  );
  const publicProfile = await fetchProfileById("1");
  const [catalogProfile] = await fetchAllProfiles();
  const ownProfile = await fetchOwnProfile("1");
  assert.deepEqual(publicProfile, { id: "1", username: "example_creator", email: "" });
  assert.deepEqual(catalogProfile, publicProfile);
  assert.equal(ownProfile.email, row.email);
  assert.deepEqual(calls.map((c) => c.table), ["profiles_public", "profiles_public", "profiles"]);
  for (const call of calls.slice(0, 2)) {
    for (const field of ["*", "email", "account_status", "status_reason"]) {
      assert.equal(call.fields.includes(field), false);
    }
  }
  assert.equal(calls[2].fields.includes("email"), true);
  assert.deepEqual(calls[2].filter, ["id", "1"]);
});

function mockAccounts(local) {
  let state;
  let config;
  const { useAuthStore } = compile("src/lib/auth-store.ts", {
    zustand: {
      create: () => (initialize) => {
        state = initialize((change) => {
          state = { ...state, ...(typeof change === "function" ? change(state) : change) };
        }, () => state);
        return { getState: () => state };
      },
    },
    "zustand/middleware": {
      createJSONStorage: () => null,
      persist: (init, options) => { config = options; return init; },
    },
    "./avatar-frames": { isAvatarFrameId: () => false },
    "./emblems": { normalizeBadgeEquipped: () => null, normalizeBadgesUnlocked: () => [] },
    "./media-storage": {},
    "./music": { normalizeFavoriteTracks: () => [] },
    "./access-control": { isEmailAllowed: (email) => Boolean(email) },
    "./supabase/config": { LOCAL_DEV_MODE: local, isSupabaseConfigured: () => !local },
    "./supabase/auth-service": { supabaseLogout: async () => {} },
    "./types": { normalizeBannerFit: () => null },
    "./ghost-data": { isGhostUser: () => false },
    "./utils": {
      initials: (s) => s[0],
      isValidUsername: () => true,
      normalizeUsername: (s) => s,
      suggestUsernameFromEmail: () => "user",
    },
  });
  return { config, getState: useAuthStore.getState };
}

test("remote session keeps only its own email in memory and never persists it", async () => {
  const me = { id: "me", name: "Me", email: "my-account@example.test", role: "member" };
  const other = { id: "other", name: "Other", email: "other@example.test", role: "member" };
  const { config, getState } = mockAccounts(false);
  const legacy = config.merge({ users: [{ ...other, password: "fake" }] }, getState());
  assert.equal(legacy.users[0].email, "");
  assert.equal(legacy.users[0].password, "");
  getState().applyRemoteSession({ currentUser: me, users: [other] });
  getState().mergePublicUsers([{ ...me, email: "" }]);
  assert.equal(getState().getCurrentUser().email, me.email);
  assert.equal(getState().getUserById(other.id).email, "");
  const persisted = config.partialize(getState());
  assert.equal(persisted.currentUserId, null);
  assert.ok(persisted.users.every((profile) => !profile.email && !profile.password));
  await getState().logout();
  assert.equal(getState().getUserById(me.id).email, "");
});

test("offline demo still keeps local accounts", () => {
  const { config, getState } = mockAccounts(true);
  const me = { id: "me", name: "Me", email: "demo@example.test", password: "demo-only" };
  const state = config.merge({ users: [me], currentUserId: me.id }, getState());
  assert.equal(state.currentUserId, "me");
  assert.equal(config.partialize(state).users[0].email, me.email);
  assert.equal(config.partialize(state).users[0].password, me.password);
});

const adminId = "12345678-1234-5678-1234-111111111111";
const userId = "12345678-1234-5678-1234-222222222222";
const valid = { userId, status: "suspended", reason: "  synthetic reason  " };
const origin = "https://forum.example.test";

function mockAdmin(opts = {}) {
  const checks = [], mutation = [], notices = [], logs = [];
  const client = {
    auth: { getUser: async () => opts.authResult ?? { data: { user: { id: adminId } } } },
    from(table) {
      assert.equal(table, "profiles");
      return {
        select(fields) {
          checks.push(fields);
          return {
            eq(name, id) {
              assert.deepEqual([name, id], ["id", adminId]);
              return this;
            },
            async maybeSingle() {
              return opts.profileResult ?? { data: { role: "admin", account_status: "active" } };
            },
          };
        },
        update(fields) {
          const write = { fields };
          mutation.push(write);
          return {
            eq(name, id) { write.target = [name, id]; return this; },
            select(fields) { write.select = fields; return this; },
            async maybeSingle() { return opts.updateResult ?? { data: { id: userId } }; },
          };
        },
      };
    },
  };
  const { POST } = compile("src/app/api/admin/account-status/route.ts", {
    "@/lib/nullysh-pay/notify-status": {
      notifyPayUserStatus: async (data) => {
        notices.push(data);
        return opts.payResult ?? { ok: true };
      },
    },
    "@/lib/security-log": { logSecurityEvent: (...data) => logs.push(data) },
    "@/lib/supabase/config": { isSupabaseConfigured: () => true },
    "@/lib/supabase/server": { getSupabaseFromRequest: () => client },
    "next/server": { NextResponse: { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) } },
  });
  const post = (body, headers = { origin, "content-type": "application/json" }) =>
    POST({ headers: new Headers(headers), nextUrl: { origin }, json: async () => body });
  return { post, checks, mutation, notices, logs };
}

test("status action stops before write when session, role, origin, or input is invalid", async () => {
  const scenarios = [
    { options: { authResult: { data: { user: { id: adminId } }, error: {} } }, status: 401 },
    { options: { profileResult: { data: { role: "member", account_status: "active" } } }, status: 403 },
    { options: { profileResult: { data: { role: "admin", account_status: "suspended" } } }, status: 403 },
    { options: { profileResult: { data: { role: "admin" } } }, status: 403 },
    { headers: { origin: "https://other.example.test", "content-type": "application/json" }, status: 403 },
    { headers: { origin, "content-type": "text/plain" }, status: 415 },
    { input: null, status: 400 },
    { input: { ...valid, userId: { id: userId } }, status: 400 },
    { input: { ...valid, reason: "a".repeat(501) }, status: 400 },
  ];
  for (const example of scenarios) {
    const { post, mutation, notices } = mockAdmin(example.options);
    const response = await post(Object.hasOwn(example, "input") ? example.input : valid, example.headers);
    assert.equal(response.status, example.status);
    assert.equal(mutation.length, 0);
    assert.equal(notices.length, 0);
  }
});

test("partner notification only runs after a database-confirmed update", async () => {
  for (const [updateResult, status] of [
    [{ data: null, error: { message: "raw backend detail" } }, 503],
    [{ data: null, error: null }, 404],
  ]) {
    const { post, notices, logs } = mockAdmin({ updateResult });
    const response = await post(valid);
    assert.equal(response.status, status);
    assert.equal(JSON.stringify(response).includes("raw backend detail"), false);
    assert.equal(notices.length, 0);
    assert.equal(logs.length, 0);
  }
  const { post, mutation, notices, checks, logs } = mockAdmin({
    payResult: { ok: false, error: "raw partner detail" },
  });
  const response = await post(valid);
  assert.deepEqual(checks, ["role,account_status"]);
  assert.deepEqual(mutation[0].target, ["id", userId]);
  assert.equal(mutation[0].select, "id");
  assert.equal(mutation[0].fields.status_reason, "synthetic reason");
  assert.deepEqual(notices, [{ forumUserId: userId, status: "suspended", reason: "synthetic reason" }]);
  assert.equal(response.body.profileUpdated, true);
  assert.equal(response.body.payNotified, false);
  assert.equal(JSON.stringify(response).includes("raw partner detail"), false);
  assert.equal(logs[0][0], "account_status_changed");
});

test("an earlier profile load cannot restore a logged-out session", async () => {
  let onAuth;
  let resolveProfile;
  let currentUserId = null;
  const transitions = [];
  const state = {
    users: [],
    get currentUserId() { return currentUserId; },
    setHydrated() {},
    applyRemoteSession({ currentUser }) {
      currentUserId = currentUser?.id ?? null;
      transitions.push(currentUserId);
    },
  };
  const useAuthStore = (select) => select(state);
  useAuthStore.getState = () => state;
  const { SupabaseAuthBridge } = compile("src/components/supabase-auth-bridge.tsx", {
    "@/lib/auth-store": { useAuthStore },
    "@/lib/forum-store": { useForumStore: { getState: () => ({ posts: [], comments: [], messages: [] }) } },
    "@/lib/ghost-data": {},
    "@/lib/social-store": { useSocialStore: { getState: () => ({ follows: [], stories: [] }) } },
    "@/lib/supabase/auth-service": {
      fetchOwnProfile: () => new Promise((resolve) => { resolveProfile = resolve; }),
      fetchAllProfiles: async () => [],
    },
    "@/lib/supabase/client": {
      getSupabaseBrowser: () => ({
        auth: {
          onAuthStateChange(listener) {
            onAuth = listener;
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
      }),
    },
    "@/lib/access-control": { isEmailAllowed: () => true },
    "@/lib/supabase/config": { isSupabaseConfigured: () => true, LOCAL_DEV_MODE: false },
    react: { useEffect: (effect) => effect() },
    "react/jsx-runtime": { jsx() {}, Fragment: Symbol("Fragment") },
  }, { window: { setTimeout: () => 1 } });
  SupabaseAuthBridge({ children: null });
  onAuth("SIGNED_IN", { user: { id: "me" } });
  onAuth("SIGNED_OUT", null);
  resolveProfile({ id: "me", email: "demo@example.test" });
  await new Promise(setImmediate);
  assert.equal(currentUserId, null);
  assert.ok(transitions.every((id) => id === null));
});
