import { test, expect } from "@playwright/test";
import {
  createPair,
  begin,
  advance,
  waitQueue,
  latestView,
  closePair,
  editCrew,
} from "./helpers.js";
test("cancel reservation preserves current work and its progress", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await editCrew(p.first);
    const panel = p.first
      .locator(".slot-card")
      .filter({ hasText: "候補者本人" });
    await p.first.locator("#action-candidate").selectOption("fundraise");
    await panel.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await p.first.locator("#action-candidate").selectOption("recover");
    await panel.getByTestId("send-order-queue").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await panel.getByRole("button", { name: "予約を解除" }).click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await expect(panel).toContainText("資金集め 実行中");
    await advance(p.a.request, 58);
    await expect
      .poll(async () => (await latestView(p.first))?.self.funds)
      .toBeCloseTo(116.06666666666666, 6);
    expect((await latestView(p.first)).self.slots.candidate.action).toBeNull();
  } finally {
    await closePair(p);
  }
});
