import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e", testMatch: "mayor*.spec.ts", timeout: 60000, workers: 1,
  reporter: [["list"]], use: { baseURL: "http://127.0.0.1:5211", viewport: { width: 1280, height: 900 }, trace: "retain-on-failure" },
  projects: [{ name: "mayor-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }],
  webServer: [
    { command: "MAYOR_E2E=1 node --import tsx tests/e2e/server.ts", url: "http://127.0.0.1:3211/health", reuseExistingServer: false },
    { command: "npx vite --config tests/e2e/vite.config.ts", url: "http://127.0.0.1:5211", reuseExistingServer: false },
  ],
});
