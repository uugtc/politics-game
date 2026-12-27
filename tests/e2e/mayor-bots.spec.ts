import { test, expect } from "@playwright/test";
import { advance, guest, waitQueue } from "./helpers.js";

test("public waiting shows the bot deadline and the debug fill starts preparation", async ({
  browser,
  request,
}) => {
  const a = await guest(browser);
  const page = await a.newPage();
  try {
    await page.goto("/?mode=mayor");
    await page.getByRole("button", { name: "公開ルームを作成" }).click();
    await expect(page.getByText(/あと \d{1,2}:\d\d で bot が入ります/)).toBeVisible();
    await page.getByRole("button", { name: "今すぐbotを入れる" }).click();
    await expect(page.getByText("重点公約を組み立てる")).toBeVisible();
    await page.getByRole("button", { name: "公約を確定して準備完了" }).click();
    const matchId = new URL(page.url()).searchParams.get("match")!;
    await waitQueue(request, matchId, 2);
    await advance(request, 2);
    await expect(page.getByRole("region", { name: "全市の公開支持率" })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator(".desk-score")).toContainText("bot");
  } finally {
    await a.close();
  }
});

test("invitation waiting does not offer bot fill", async ({ browser }) => {
  const a = await guest(browser);
  const page = await a.newPage();
  try {
    await page.goto("/?mode=mayor");
    await page.getByRole("radio", { name: "招待対戦" }).check();
    await page.getByRole("button", { name: "招待ルームを作成" }).click();
    await expect(page.getByRole("button", { name: "招待リンクをコピー" })).toBeVisible();
    await expect(page.getByText(/bot が入ります/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "今すぐbotを入れる" })).toHaveCount(0);
  } finally {
    await a.close();
  }
});
