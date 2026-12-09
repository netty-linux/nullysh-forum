const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { test } = require("node:test");

function load(env, context) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync("src/lib/server/hosted-media-settings.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", "process", code)(mod.exports, (name) => {
    if (name === "server-only") return {};
    if (name === "@opennextjs/cloudflare") return { getCloudflareContext: context };
    throw new Error("Unexpected dependency");
  }, { env });
  return mod.exports;
}

test("production uses only Worker secrets, never the build machine's credentials", async () => {
  const api = load({ NODE_ENV: "production", OPENAI_API_KEY: "build-only" }, async () => ({ env: {
    OPENAI_API_KEY: "worker-general", NULLYSH_OPENAI_CHILD_SAFETY_API_KEY: "worker-specialized",
    NULLYSH_ENABLE_APPROVED_IMAGE_MODERATION: "true",
  } }));
  assert.deepEqual(await api.readHostedModerationSettings(), {
    generalKey: "worker-general", childSafetyKey: "worker-specialized",
  });
});

test("missing bindings, credentials or explicit activation keep moderation unavailable", async () => {
  for (const settings of [ {}, { OPENAI_API_KEY: "general" }, {
    OPENAI_API_KEY: "general", NULLYSH_OPENAI_CHILD_SAFETY_API_KEY: "specialized",
  }, { NULLYSH_ENABLE_APPROVED_IMAGE_MODERATION: "true", OPENAI_API_KEY: "general" } ]) {
    const api = load({ NODE_ENV: "production" }, async () => ({ env: settings }));
    assert.equal(await api.readHostedModerationSettings(), null);
  }
  const unavailable = load({ NODE_ENV: "production", OPENAI_API_KEY: "build-only" }, async () => { throw new Error("No Worker"); });
  assert.deepEqual(await unavailable.readHostedMediaSettings(), {});
});
