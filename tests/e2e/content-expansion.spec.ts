import { test, expect } from "@playwright/test";
import { createPair, begin, closePair, latestView, advance, editCrew, waitQueue } from "./helpers.js";
import { mkdir } from "node:fs/promises";

test("resident context and the demand shuttle are usable in preparation and private research", async ({ browser }) => {
  const p = await createPair(browser);
  try {
    await expect(p.first.locator(".city-brief")).toContainText("商店主が多く");
    const choice = p.first.locator('input[value="transit.demand"]');
    await choice.check();
    await expect(choice).toBeChecked();
    await expect(p.first.locator(".budget-meter")).toContainText("3");
    for (const width of [1280, 390]) {
      await p.first.setViewportSize({ width, height: 940 });
      expect(await p.first.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await p.first.setViewportSize({ width: 1280, height: 940 });
    await mkdir("docs/verification/content-expansion-2026-10-25", { recursive: true });
    await p.first.screenshot({ path: "docs/verification/content-expansion-2026-10-25/preparation.png", fullPage: true });
    await begin(p);
    expect((await latestView(p.first)).self.policies.transit).toBe("transit.demand");
    await editCrew(p.first, "スタッフ 1班");
    await p.first.locator("#action-staff1").selectOption("poll");
    await p.first.locator(".slot-card").filter({ hasText: "スタッフ 1班" }).getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 46);
    await expect.poll(async () => (await latestView(p.first)).self.polls.length).toBe(1);
    const poll = (await latestView(p.first)).self.polls[0]!;
    expect(poll.research?.policies.some((policy) => policy.policyId === "transit.demand")).toBe(true);
    expect((await latestView(p.second)).self.polls).toHaveLength(0);
    await p.first.keyboard.press("Escape");
    await p.first.getByRole("button", { name: /の公約調査の結果$/ }).first().click();
    const dialog = p.first.getByRole("dialog", { name: "公約調査", exact: true });
    await dialog.getByRole("tab", { name: "公共交通", exact: true }).click();
    await expect(dialog.getByText("予約型の小型乗合交通を導入", { exact: true })).toBeVisible();
  } finally {
    await closePair(p);
  }
});
