import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/**/test/**/*.test.ts",
      "apps/**/test/**/*.test.ts",
      "tests/unit/**/*.test.ts",
    ],
    exclude: [
      "**/node_modules/**",
      "tests/e2e/**",
      "tests/load/**",
      "tests/integration/**",
    ],
  },
});
