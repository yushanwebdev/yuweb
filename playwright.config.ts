import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  retries: 0,
  fullyParallel: true,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    trace: "off",
    // Pages ship no JavaScript (personal site: none at all), so the default is JS off.
    // Specs that need page.evaluate / axe opt in explicitly (see tests/e2e/helpers.ts).
    javaScriptEnabled: false,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "node tests/support/server.ts",
    port: 4301,
    reuseExistingServer: !process.env["CI"],
    stdout: "pipe",
    timeout: 30_000,
  },
});
