import { test, expect } from "@playwright/test";
import {
  createPair,
  begin,
  advance,
  waitQueue,
  views,
  latestView,
  closePair,
  editCrew,
} from "./helpers.js";
test("every received snapshot withholds opponent secrets and reveals the review only after vote", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await p.second.locator('input[value="development.large"]').check();
    await begin(p);
    await advance(p.a.request, 120);
    await p.second.getByRole("button", { name: /資金援助を開く/ }).click();
    await p.second
      .getByRole("button", { name: "条件を確認して受ける" })
      .first()
      .click();
    await p.second.keyboard.press("Escape");
    await waitQueue(p.b.request, p.matchId);
    await advance(p.a.request, 1);
    await editCrew(p.first, "スタッフ 1班");
    await p.first.locator("#action-staff1").selectOption("investigate");
    const staff = p.first
      .locator(".slot-card")
      .filter({ hasText: "スタッフ 1班" });
    await staff.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 91);
    await expect
      .poll(async () => (await latestView(p.first))?.elapsed)
      .toBe(212);
    const privateView = await latestView(p.first);
    expect(privateView.self.evidence).toHaveLength(1);
    const eid = privateView.self.evidence[0].id;
    for (const page of [p.first, p.second])
      for (const v of await views(page)) {
        expect(v.review).toBeNull();
        expect(
          v.candidates.every(
            (c: any) =>
              !("funds" in c) &&
              !("slots" in c) &&
              !("contract" in c) &&
              !("evidence" in c),
          ),
        ).toBe(true);
        expect(JSON.stringify(v)).not.toMatch(
          /"(?:seed|ratings|voters|weights)":/,
        );
      }
    expect(JSON.stringify(await views(p.second))).not.toContain(eid);
    await p.first.keyboard.press("Escape");
    await p.first.getByRole("button", { name: /不正調査を開く/ }).click();
    await p.first
      .getByRole("button", { name: "公表する", exact: true })
      .click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await p.first.keyboard.press("Escape");
    await expect(
      p.second.getByText(/選挙管理機関が秘密資金援助を確認しました/).first(),
    ).toBeVisible();
    await advance(p.a.request, 867);
    await expect(
      p.first.getByRole("heading", { name: "陣営の振り返り" }),
    ).toBeVisible();
    const resultView = await latestView(p.first);
    expect(resultView.review.some((r: any) => r.contract?.exposed)).toBe(true);
    expect(
      (await latestView(p.second)).review.some(
        (r: any) => r.evidence.length > 0,
      ),
    ).toBe(true);
  } finally {
    await closePair(p);
  }
});
