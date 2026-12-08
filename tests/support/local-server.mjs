import { spawn } from "node:child_process";
import { cpSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../../", import.meta.url));
// No secrets or existing Next cache are copied into the test workspace.
const tempRoot = realpathSync(tmpdir());
const sandbox = mkdtempSync(join(tempRoot, "nullysh-e2e-"));
const dependencies = join(sandbox, "node_modules");
const installedDependencies = realpathSync(join(project, "node_modules"));

function cleanSandbox() {
  try {
    // Validate the exact mkdtemp directory, then remove the link itself first.
    if (dirname(sandbox) !== tempRoot || !basename(sandbox).startsWith("nullysh-e2e-") ||
        realpathSync(sandbox) !== sandbox) return;
    const link = lstatSync(dependencies, { throwIfNoEntry: false });
    if (link) {
      if (!link.isSymbolicLink() || realpathSync(dependencies) !== installedDependencies) return;
      unlinkSync(dependencies);
    }
    rmSync(sandbox, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
  } catch (error) {
    console.warn("Could not remove the isolated test workspace:", error.message);
  }
}
process.once("exit", cleanSandbox);
symlinkSync(installedDependencies, dependencies, process.platform === "win32" ? "junction" : "dir");
for (const name of ["src", "public", "package.json", "tsconfig.json", "postcss.config.mjs"]) {
  cpSync(join(project, name), join(sandbox, name), { recursive: true });
}
const appConfig = readFileSync(join(project, "next.config.ts"), "utf8");
// Cloudflare bindings are not part of this offline development test.
const nextConfig = appConfig
  .replace(/^import\s+\{\s*initOpenNextCloudflareForDev\s*\}\s+from\s+["']@opennextjs\/cloudflare["'];?\r?\n/m, "")
  .replace(/^(?:if \(process\.env\.NODE_ENV === "development" && !neonPreview\) )?initOpenNextCloudflareForDev\(\);?\r?\n/m, "");
if (nextConfig.includes("initOpenNextCloudflareForDev(")) {
  throw new Error("The offline test server cannot initialize Cloudflare bindings.");
}
writeFileSync(join(sandbox, "next.config.ts"), nextConfig);

const fallbackFonts = join(sandbox, "test-fonts.cjs");
writeFileSync(fallbackFonts, [
  'module.exports = new Proxy({}, { get(_, url) {',
  '  const family = String(url).includes("Geist") ? "Geist Mono" : "Inter";',
  '  return "@font-face { font-family: " + JSON.stringify(family) + "; src: local(Arial); }";',
  '} });',
].join("\n"));

const osEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) =>
    /^(path|pathext|home|userprofile|homedrive|homepath|systemroot|windir|comspec|temp|tmp|tmpdir|appdata|localappdata|lang|lc_all)$/i.test(key)
  ),
);
const child = spawn(process.execPath, [
  join(project, "node_modules", "next", "dist", "bin", "next"),
  "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "4179",
], {
  cwd: sandbox,
  stdio: "inherit",
  env: {
    ...osEnv,
    NODE_ENV: "development",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fallbackFonts,
    NEXT_PUBLIC_NULLYSH_ENABLE_SUPABASE_DEV: "false",
    NEXT_PUBLIC_SUPABASE_URL: "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
  },
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  if (!process.exitCode) process.exitCode = signal ? 0 : (code ?? 1);
});

async function warmRoute(pathname) {
  const deadline = Date.now() + 180_000;
  const url = new URL(pathname, "http://127.0.0.1:4179");
  while (child.exitCode == null && child.signalCode == null && Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(150_000) });
      if (response.ok) {
        await response.arrayBuffer();
        return;
      }
      await response.body?.cancel();
      throw new Error("E2E route " + pathname + " returned " + response.status);
    } catch (error) {
      if (error.cause?.code !== "ECONNREFUSED") throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error("Isolated E2E server did not start");
}

try {
  // Compile routes before the per-test clocks start on slow development machines.
  await warmRoute("/login");
  await warmRoute("/app");
  console.log("NULLYSH_E2E_READY");
} catch (error) {
  console.error(error);
  child.kill("SIGTERM");
  process.exitCode = 1;
}
