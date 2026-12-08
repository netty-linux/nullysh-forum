import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseURL = "http://127.0.0.1:4179";
const executablePath = process.env.NULLYSH_TEST_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: join(tmpdir(), 'nullysh-playwright-' + process.pid),
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 12_000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    contextOptions: { reducedMotion: "reduce" },
    serviceWorkers: "block",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  webServer: {
    command: "node tests/support/local-server.mjs",
    wait: { stdout: /NULLYSH_E2E_READY/ },
    stdout: "pipe",
    reuseExistingServer: false,
    timeout: 240_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
  },
});
