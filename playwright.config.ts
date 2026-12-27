import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: "mayor*.spec.ts",
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:5211",
    viewport: { width: 1280, height: 720 },
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 720 },
      },
    },
  ],
  webServer: [
    {
      command: "node --import tsx tests/e2e/server.ts",
      url: "http://127.0.0.1:3211/health",
      reuseExistingServer: false,
    },
    {
      command: "npx vite --config tests/e2e/vite.config.ts",
      url: "http://127.0.0.1:5211",
      reuseExistingServer: false,
    },
  ],
});
