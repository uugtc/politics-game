import { test, expect } from "@playwright/test";
import { guest } from "./helpers.js";

test("development mode selector enables both modes", async ({ browser }) => {
  const context = await guest(browser);
  try {
    const page = await context.newPage();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "市長選" })).toBeVisible();
      await expect(page.getByRole("link", { name: "都市政治運営をはじめる" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.goto("/");
    await page.getByRole("link", { name: "市長選をはじめる" }).click();
    await expect(page.getByRole("heading", { name: "対戦を始める" })).toBeVisible();
    await page.getByRole("link", { name: "モード選択へ" }).click();
    await expect(page.getByRole("heading", { name: "市長選" })).toBeVisible();
  } finally { await context.close(); }
});
