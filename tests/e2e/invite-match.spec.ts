import { test, expect } from "@playwright/test";
import {
  createPair,
  begin,
  advance,
  waitQueue,
  closePair,
  editCrew,
} from "./helpers.js";
import { mkdir } from "node:fs/promises";
test("two independent browsers select policies, act, and reach a fixed election result", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await p.first.locator('input[value="development.large"]').check();
    await mkdir("docs/verification", { recursive: true });
    for (const [width, height] of [
      [1920, 1080],
      [680, 940],
    ]) {
      await p.first.setViewportSize({ width: width!, height: height! });
      await p.first.evaluate(() => window.scrollTo(0, 0));
      expect(
        await p.first.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await p.first.screenshot({
        path: `docs/verification/preparation-${width}.png`,
      });
    }
    await p.first.setViewportSize({ width: 1280, height: 720 });
    await begin(p);
    await p.second.getByRole("button", { name: "両陣営の公約を開く" }).click();
    await expect(
      p.second.getByText("大規模再開発", { exact: false }).first(),
    ).toBeVisible();
    await p.second.keyboard.press("Escape");
    await editCrew(p.first);
    await p.first.locator("#issue-candidate").selectOption("transit");
    const candidate = p.first
      .locator(".slot-card")
      .filter({ hasText: "候補者本人" });
    await candidate.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 16);
    await expect(candidate).toContainText("街頭演説 実行中");
    await expect(
      p.second.locator(".city-board-district").first(),
    ).toContainText("相 演説 · 交通");
    await p.first.keyboard.press("Escape");
    await mkdir("docs/verification", { recursive: true });
    await p.first.evaluate(() => window.scrollTo(0, 0));
    await p.first.screenshot({
      path: "docs/verification/campaign.png",
      fullPage: true,
    });
    for (const [width, height] of [
      [1920, 1080],
      [1280, 720],
      [680, 940],
    ]) {
      await p.first.setViewportSize({ width: width!, height: height! });
      await p.first.evaluate(() => window.scrollTo(0, 0));
      expect(
        await p.first.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await p.first.screenshot({
        path: `docs/verification/campaign-${width}.png`,
      });
    }
    await p.first.setViewportSize({ width: 1920, height: 1080 });
    await editCrew(p.first);
    await p.first.screenshot({ path: "docs/verification/campaign-orders.png" });
    await p.first.keyboard.press("Escape");
    await advance(p.a.request, 1064);
    await expect(
      p.first.getByRole("heading", { name: "開票結果" }),
    ).toBeVisible();
    await expect(
      p.second.getByRole("heading", { name: "開票結果" }),
    ).toBeVisible();
    await expect(
      p.first.getByText("メモリ上のみ", { exact: true }),
    ).toBeVisible();
    for (const [width, height] of [
      [1920, 1080],
      [680, 940],
    ]) {
      await p.first.setViewportSize({ width: width!, height: height! });
      await p.first.evaluate(() => window.scrollTo(0, 0));
      expect(
        await p.first.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await p.first.screenshot({
        path: `docs/verification/results-${width}.png`,
      });
    }
  } finally {
    await closePair(p);
  }
});
