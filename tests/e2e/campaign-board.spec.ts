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

test("the command board fits the viewport and detail dialogs return keyboard focus", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    for (const [width, height] of [
      [1920, 1080],
      [1280, 720],
      [680, 940],
      [390, 844],
    ]) {
      await p.first.setViewportSize({ width: width!, height: height! });
      expect(
        await p.first.evaluate(() => ({
          vertical: document.documentElement.scrollHeight <= innerHeight,
          horizontal: document.documentElement.scrollWidth <= innerWidth,
        })),
      ).toEqual({ vertical: true, horizontal: true });
      await expect(
        p.first.getByRole("region", { name: "4つの地区" }),
      ).toBeInViewport();
      for (const chart of await p.first
        .locator(".city-board-donut-chart")
        .all()) {
        await expect(chart).toBeInViewport({ ratio: 1 });
      }
      if (width! > 760) {
        for (const location of await p.first.locator(".crew-location").all()) {
          await expect(location).toBeInViewport({ ratio: 1 });
        }
      }
      const funding = p.first.getByRole("button", { name: /資金援助を開く/ });
      await funding.click();
      const dialog = p.first.getByRole("dialog", { name: "資金援助" });
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByText("団体からの資金援助", { exact: true }),
      ).toBeVisible();
      await p.first.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await expect(funding).toBeFocused();
      if (width! <= 760) {
        await p.first
          .getByRole("button", { name: "陣営に指示", exact: true })
          .click();
        await editCrew(p.first, "スタッフ 2班");
        await expect(
          p.first.getByRole("dialog", { name: "陣営への指示", exact: true }),
        ).toBeVisible();
        await p.first.keyboard.press("Escape");
        await p.first
          .getByRole("button", { name: "街の地図", exact: true })
          .click();
      }
    }
    await p.first.setViewportSize({ width: 1280, height: 720 });
    await p.first
      .getByRole("button", { name: "地区の詳細", exact: true })
      .click();
    await p.first
      .getByRole("button", { name: "この地区の公約調査を見る" })
      .click();
    await expect(
      p.first.getByRole("dialog", { name: "公約調査", exact: true }),
    ).toBeVisible();
    await p.first.keyboard.press("Escape");
    await p.first
      .getByRole("button", { name: "候補者本人の指示を編集", exact: true })
      .click();
    const orders = p.first.getByRole("dialog", { name: "陣営への指示" });
    await expect(orders.getByTestId("current-action")).toBeVisible();
    await expect(orders.getByTestId("send-order-now")).toBeInViewport();
    await p.first.keyboard.press("Escape");
    await expect(
      p.first.getByRole("button", {
        name: "候補者本人の指示を編集",
        exact: true,
      }),
    ).toBeFocused();
  } finally {
    await closePair(p);
  }
});

test("every public speech and advertisement stays visible with an accessible support breakdown", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    const firstDistrict = p.first.locator(".city-board-district").first();
    await expect(
      firstDistrict.getByRole("button", { name: /自分.*%.*相手.*%.*無支持.*%/ }),
    ).toBeVisible();
    for (const page of [p.first, p.second]) {
      await editCrew(page);
      await page.getByTestId("send-order-now").click();
      await editCrew(page, "広告枠");
      await page.getByTestId("send-order-now").click();
      await page.keyboard.press("Escape");
    }
    await waitQueue(p.a.request, p.matchId, 4);
    await advance(p.a.request, 16);
    await expect(
      firstDistrict.locator(".city-board-activity-item"),
    ).toHaveCount(4);
    for (const activity of await firstDistrict
      .locator(".city-board-activity-item")
      .all()) {
      await expect(activity).toBeInViewport({ ratio: 1 });
    }
    const crew = p.first.locator(".crew-card").first();
    await expect(crew.locator(".crew-location")).toBeInViewport({ ratio: 1 });
    await expect(crew.getByText(/残り/)).toBeInViewport({ ratio: 1 });
    await p.first.screenshot({
      path: "docs/verification/campaign-active-1280.png",
    });
  } finally {
    await closePair(p);
  }
});

test("a completed policy survey is discoverable on its district and stays a private snapshot", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await p.first
      .getByRole("button", { name: "スタッフ 2班の指示を編集", exact: true })
      .click();
    await p.first.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 61);
    await expect
      .poll(async () => (await latestView(p.first)).self.polls.length)
      .toBe(1);
    await p.first.keyboard.press("Escape");
    const report = p.first.getByRole("button", { name: /公約調査が完了/ });
    await expect(report).toBeInViewport();
    await report.click();
    const dialog = p.first.getByRole("dialog", { name: "公約調査" });
    await expect(
      dialog.getByRole("heading", { name: "争点の重視度" }),
    ).toBeVisible();
    await expect(dialog.getByRole("img", { name: /賛否の内訳/ })).toHaveCount(
      3,
    );
    await dialog.getByRole("tab", { name: "公共交通", exact: true }).click();
    await expect(
      dialog.getByText("郊外バスを増便", { exact: true }),
    ).toBeVisible();
    const saved = (await latestView(p.first)).self.polls[0];
    expect(saved.research.policies).toHaveLength((await latestView(p.first)).catalog.policies.length);
    expect((await latestView(p.second)).self.polls).toHaveLength(0);
    await advance(p.a.request, 30);
    await expect
      .poll(async () => (await latestView(p.first)).elapsed)
      .toBeGreaterThanOrEqual(91);
    expect((await latestView(p.first)).self.polls[0]).toEqual(saved);
    await p.first.screenshot({ path: "docs/verification/policy-survey.png" });
  } finally {
    await closePair(p);
  }
});

test("crew moves on the map and investigation results have a separate persistent alert", async ({ browser }) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await expect(p.first.getByRole("region", { name: "自陣営の現在地" })).toBeVisible();
    await editCrew(p.first);
    await p.first.getByTestId("send-order-now").click();
    await p.first.keyboard.press("Escape");
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await expect(p.first.locator('[data-crew="candidate"]')).toHaveAttribute("data-stage", "moving");
    await advance(p.a.request, 15);
    await expect(p.first.locator('[data-crew="candidate"]')).toHaveAttribute("data-stage", "working");
    await editCrew(p.first, "スタッフ 1班");
    await p.first.locator("#action-staff1").selectOption("investigate");
    await p.first.getByTestId("send-order-now").click();
    await p.first.keyboard.press("Escape");
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 91);
    await expect(p.first.locator('.crew-card').nth(1).getByText("調査完了")).toBeVisible();
    await expect(p.first.getByRole("button", { name: /不正調査を開く/ })).toContainText("未読 1");
    for (const width of [1280, 390]) {
      await p.first.setViewportSize({ width, height: width === 390 ? 844 : 720 });
      expect(await p.first.evaluate(() => ({ vertical: document.documentElement.scrollHeight <= innerHeight, horizontal: document.documentElement.scrollWidth <= innerWidth }))).toEqual({ vertical: true, horizontal: true });
      await expect(p.first.getByRole("button", { name: /不正調査が完了/ })).toBeInViewport();
      if (width === 1280) for (const location of await p.first.locator(".crew-location").all()) await expect(location).toBeInViewport({ ratio: 1 });
      await p.first.screenshot({ path: `docs/verification/campaign-feedback-2026-10-27/investigation-${width}.png`, animations: "disabled" });
    }
    await p.first.setViewportSize({ width: 1280, height: 720 });
    await p.first.getByRole("button", { name: /資金援助を開く/ }).click();
    await expect(p.first.getByRole("dialog").getByText("過去の調査履歴")).toHaveCount(0);
    await p.first.keyboard.press("Escape");
    await p.first.getByRole("button", { name: /不正調査が完了/ }).click();
    await expect(p.first.getByRole("dialog", { name: "不正調査" })).toBeVisible();
    await expect(p.first.getByRole("dialog").getByText(/確認できませんでした/)).toBeVisible();
    await p.first.keyboard.press("Escape");
    await expect(p.first.getByRole("button", { name: /不正調査を開く/ })).not.toContainText("未読");
  } finally { await closePair(p); }
});

test("city headlines stay separate from unread important news and survive reconnect without duplicate alerts", async ({ browser }) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await advance(p.a.request, 30);
    await expect(p.first.locator('.board-news-label')).toHaveText("街の話題");
    await expect(p.first.locator('.board-news-message')).not.toContainText("ニュースはここに");
    await advance(p.a.request, 450);
    await expect(p.first.getByRole("region", { name: "未確認のお知らせ" })).toContainText("重要ニュース");
    await advance(p.a.request, 300);
    await expect(p.first.locator('.board-news-label')).toHaveText("街の話題");
    await expect(p.first.getByRole("region", { name: "未確認のお知らせ" })).toContainText("重要ニュース");
    await p.first.reload();
    await expect(p.first.getByRole("region", { name: "未確認のお知らせ" })).toBeVisible();
    const headline = (await latestView(p.first)).timeline.find((e: any) => e.kind === "news").message;
    await p.first.getByRole("button", { name: /重要ニュース.*確認する/ }).click();
    const focused = p.first.locator(".timeline-entry-focused");
    await expect(focused.getByText(headline, { exact: true })).toBeInViewport();
    await expect(focused).toHaveAttribute("aria-current", "true");
    await p.first.keyboard.press("Escape");
    await p.first.reload();
    await expect(p.first.getByRole("heading", { name: "陣営の行動" })).toBeVisible();
    await expect(p.first.getByRole("button", { name: /重要ニュース.*確認する/ })).toHaveCount(0);
    await expect(p.first.getByRole("region", { name: "未確認のお知らせ" })).toContainText("注目ニュース");
  } finally { await closePair(p); }
});

test("simultaneous district surveys clear independently when read inside the report", async ({ browser }) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    for (const [crew, id, district] of [["スタッフ 1班", "staff1", "station-oldtown"], ["スタッフ 2班", "staff2", "factory-riverside"]]) {
      await editCrew(p.first, crew);
      await p.first.locator(`#action-${id}`).selectOption("poll");
      await p.first.locator(`#district-${id}`).selectOption(district);
      await p.first.getByTestId("send-order-now").click();
    }
    await p.first.keyboard.press("Escape");
    await waitQueue(p.a.request, p.matchId, 2);
    await advance(p.a.request, 46);
    await expect(p.first.getByRole("button", { name: "公約調査の結果を開く" })).toContainText("未読 2");
    await p.first.getByRole("button", { name: "公約調査の結果を開く" }).click();
    await p.first.getByRole("combobox", { name: "調査結果の地区" }).selectOption("factory-riverside");
    await p.first.keyboard.press("Escape");
    await expect(p.first.getByRole("button", { name: "公約調査の結果を開く" })).not.toContainText("未読");
  } finally { await closePair(p); }
});

test("temporary opinion news shows impact and fading without leaking future headlines", async ({ browser }) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    expect((await latestView(p.first)).news.active).toHaveLength(0);
    await advance(p.a.request, 90);
    await expect(p.first.locator('.board-news-label')).toHaveText("ニュース・小");
    await p.first.getByRole("button", { name: "ニュースの影響を見る" }).click();
    const dialog = p.first.getByRole("dialog", { name: "ニュースと街の関心" });
    await expect(dialog.getByText("隣町のバス見直し案が話題に", { exact: true })).toBeVisible();
    await expect(dialog.getByText("高まり中", { exact: true })).toBeVisible();
    await expect(dialog.getByText("市民団体が暮らしの相談状況を公表", { exact: true })).toHaveCount(0);
    await advance(p.a.request, 15);
    await expect(dialog.getByText("薄れつつある", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("meter", { name: "隣町のバス見直し案が話題にの現在の影響" })).toHaveAttribute("value", "0.035");
    await advance(p.a.request, 45);
    await expect(dialog.getByRole("meter", { name: "隣町のバス見直し案が話題にの現在の影響" })).toHaveAttribute("value", "0.0175");
    await advance(p.a.request, 45);
    await expect(dialog.getByText("隣町のバス見直し案が話題に", { exact: true })).toHaveCount(0);
    await p.first.keyboard.press("Escape");
    await advance(p.a.request, 45);
    await expect(p.first.getByRole("region", { name: "未確認のお知らせ" })).toContainText("注目ニュース");
    expect((await latestView(p.first)).news.active.some((n: any) => n.tier === 'medium')).toBe(true);
    await advance(p.a.request, 30);
    await p.first.getByRole("button", { name: "ニュースの影響を見る" }).click();
    for (const width of [1280, 390]) {
      await p.first.setViewportSize({width,height:width===390?844:720});
      await expect(dialog).toBeInViewport();
      expect(await p.first.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await p.first.screenshot({path:`docs/verification/transient-news-2026-10-27/news-${width}.png`,animations:"disabled"});
    }
  } finally { await closePair(p); }
});
