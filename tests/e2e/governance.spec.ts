import { test, expect, type APIRequestContext } from "@playwright/test";
import { guest, testServer } from "./helpers";

async function advance(request: APIRequestContext, seconds: number) {
  const response = await request.post(`${testServer}/__test/governance/advance`, { data: { seconds } });
  expect(response.ok()).toBe(true);
}

test("都市政治運営の入口とソロで2期を進める", async ({ browser }) => {
  const context = await guest(browser);
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("link", { name: "都市政治運営をはじめる" }).click();
  await expect(page.getByRole("heading", { name: "政策で、街の未来をつくる。" })).toBeVisible();
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await expect(page.getByRole("heading", { name: "政党の集合を待っています" })).toBeVisible();
  await page.getByRole("button", { name: "このメンバーで開始" }).click();
  await expect(page.getByRole("heading", { name: "あなたの党の目標" })).toBeVisible();
  while (await page.locator(".gov-policy-grid input:checked").count()) await page.locator(".gov-policy-grid input:checked").first().uncheck();
  await page.getByRole("checkbox", { name: /乗継・時刻表改善/ }).check();
  await page.getByRole("button", { name: "重点公約を保存" }).click();
  await expect(page.getByRole("status").filter({ hasText: "操作を受け付けました" })).toBeVisible();
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(page.getByRole("button", { name: "再開", exact: true })).toBeVisible();
  await advance(context.request, 10);
  await expect(page.locator(".gov-clock strong")).toHaveText("2:00");
  await page.getByRole("button", { name: "再開", exact: true }).click();
  await page.getByRole("button", { name: "準備完了" }).click();
  await expect(page.getByRole("heading", { name: "地区に活動を配分" })).toBeVisible();
  await page.getByRole("button", { name: "活動配分を更新" }).click();
  await advance(context.request, 360);
  await expect(page.getByRole("heading", { name: "過半数を集めて政府をつくる" })).toBeVisible();
  await advance(context.request, 60);
  await expect(page.getByRole("heading", { name: "議会と政策" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/politics-governance-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "議案を提出" }).click();
  await expect(page.getByRole("status").filter({ hasText: "操作を受け付けました" })).toBeVisible();
  await page.getByRole("tab", { name: "市の状態・財政" }).click();
  await expect(page.getByRole("heading", { name: "将来の支払いを確かめる" })).toBeVisible();
  await expect(page.locator(".gov-numbers > div").filter({ hasText: "返済後の年間収支" }).locator("strong")).toHaveText(/^-?\d+\.\d$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "議会と政策" })).toBeVisible();
  await advance(context.request, 720 + 360 + 60 + 720);
  await expect(page.getByRole("heading", { name: "2期の成果" })).toBeVisible();
  await expect(page.getByText("第1期の得点", { exact: true }).first()).toBeVisible();
  await context.close();
});

test("都市政治運営は狭い画面でも操作できる", async ({ browser }) => {
  const context = await guest(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?mode=governance");
  await expect(page.getByRole("heading", { name: "政策で、街の未来をつくる。" })).toBeVisible();
  await page.getByRole("button", { name: "ルームを作成" }).click();
  await page.getByRole("button", { name: "このメンバーで開始" }).click();
  await expect(page.getByRole("heading", { name: "あなたの党の目標" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/politics-governance-mobile.png", fullPage: true });
  await context.close();
});

test("4人で同期し、私的な交渉の公開範囲と復帰を保つ", async ({ browser }) => {
  const contexts = await Promise.all([1, 2, 3, 4].map(() => guest(browser)));
  try {
    const pages = await Promise.all(contexts.map(c => c.newPage()));
    const first = pages[0]!;
    await first.goto("/?mode=governance");
    await first.getByLabel("人間の参加人数").selectOption("4");
    await first.getByRole("button", { name: "ルームを作成" }).click();
    await expect(first.getByRole("heading", { name: "政党の集合を待っています" })).toBeVisible();
    const invite = await first.getByLabel("招待リンク", { exact: true }).inputValue();
    for (const page of pages.slice(1)) {
      await page.goto(invite);
      await expect(page.getByRole("heading", { name: "政党の集合を待っています" })).toBeVisible();
    }
    await first.getByRole("button", { name: "このメンバーで開始" }).click();
    for (const page of pages) await expect(page.getByRole("heading", { name: "あなたの党の目標" })).toBeVisible();
    await advance(contexts[0]!.request, 120 + 360 + 60);
    for (const page of pages) await expect(page.getByRole("heading", { name: "議会と政策" })).toBeVisible();
    await first.getByRole("button", { name: "議案を提出" }).click();
    await expect(first.getByRole("status").filter({ hasText: "操作を受け付けました" })).toBeVisible();
    await advance(contexts[0]!.request, 1);
    const bill = first.locator(".gov-bill.active").first();
    await expect(bill).toBeVisible();
    await bill.getByRole("button", { name: "賛成", exact: true }).click();
    await expect(bill.getByText("現在：賛成", { exact: true })).toBeVisible();
    await expect(pages[1]!.locator(".gov-bill.active").first().getByText("現在：未投票", { exact: true })).toBeVisible();
    await bill.getByRole("button", { name: "本文を修正", exact: true }).click();
    const amendment = bill.locator(".gov-panel");
    await amendment.getByRole("combobox", { name: "対象", exact: true }).selectOption("station");
    await amendment.getByRole("button", { name: "修正を提出" }).click();
    await expect(bill.getByText("現在：未投票", { exact: true })).toBeVisible();
    await bill.getByText("本文の変更履歴（2版）", { exact: true }).click();
    await expect(bill.getByText("変更した項目：対象地区", { exact: true })).toBeVisible();
    for (const page of pages) {
      const votingBill = page.locator(".gov-bill.active").first();
      await votingBill.getByRole("button", { name: "賛成", exact: true }).click();
      await expect(votingBill.getByText("現在：賛成", { exact: true })).toBeVisible();
    }
    for (const page of pages) await page.getByRole("tab", { name: "交渉", exact: true }).click();
    await first.locator(".gov-recipients input").first().check();
    await first.getByLabel("添える短文（160文字まで）").fill("この提案は2党だけの相談です");
    await first.getByRole("button", { name: "協力を提案" }).click();
    await expect(pages[1]!.getByText("この提案は2党だけの相談です", { exact: true })).toBeVisible();
    await expect(pages[2]!.getByText("この提案は2党だけの相談です", { exact: true })).toHaveCount(0);
    await first.getByRole("button", { name: "記録を全党に公開" }).click();
    await expect(pages[2]!.getByText("この提案は2党だけの相談です", { exact: true })).toBeVisible();
    await pages[1]!.reload();
    await expect(pages[1]!.getByRole("heading", { name: "議会と政策" })).toBeVisible();
    const restoredBill = pages[1]!.locator(".gov-bill.active").first();
    await restoredBill.getByText("本文の変更履歴（2版）", { exact: true }).click();
    await expect(restoredBill.getByText("変更した項目：対象地区", { exact: true })).toBeVisible();
    await advance(contexts[0]!.request, 91);
    await expect(pages[1]!.getByText(/工事中・完成まで[1-9]/).first()).toBeVisible();
    await pages[1]!.getByRole("tab", { name: "公開の記録" }).click();
    await expect(pages[1]!.getByText(/採決結果：/).first()).toBeVisible();
    const historicalVote = await pages[1]!.getByText(/採決結果：/).first().innerText();
    await advance(contexts[0]!.request, 628 + 360);
    await expect(pages[1]!.getByRole("heading", { name: "過半数を集めて政府をつくる" })).toBeVisible();
    await pages[1]!.getByRole("tab", { name: "公開の記録", exact: true }).click();
    await expect(pages[1]!.getByText(/採決結果：/).first()).toHaveText(historicalVote);
    await expect(pages[1]!.getByText(/採決結果：/).first()).not.toContainText("—議席");
  } finally { for (const context of contexts) await context.close(); }
});

test("待合室を閉じたら全員に通知され、ソロも終了して新しく始められる", async ({ browser }) => {
  const host = await guest(browser), visitor = await guest(browser);
  try {
    const first = await host.newPage(), second = await visitor.newPage();
    await first.goto("/?mode=governance");
    await first.getByLabel("人間の参加人数").selectOption("2");
    await first.getByRole("button", { name: "ルームを作成" }).click();
    await expect(first.getByRole("heading", { name: "政党の集合を待っています" })).toBeVisible();
    await second.goto(await first.getByLabel("招待リンク", { exact: true }).inputValue());
    await expect(second.getByRole("heading", { name: "政党の集合を待っています" })).toBeVisible();
    await first.getByRole("button", { name: "部屋を閉じてロビーへ", exact: true }).click();
    await expect(first.getByText("この部屋は全員の参加を取り消して閉じます。", { exact: true })).toBeVisible();
    await first.getByRole("button", { name: "全員の参加を取り消して閉じる", exact: true }).click();
    await expect(first.getByRole("heading", { name: "政策で、街の未来をつくる。" })).toBeVisible();
    await expect(second.getByRole("heading", { name: "部屋が閉じられました", exact: true })).toBeVisible();
    await expect(second.getByRole("heading", { name: "2期の成果", exact: true })).toHaveCount(0);
    await second.getByRole("button", { name: "ロビーへ戻る", exact: true }).click();
    await expect(second.getByRole("button", { name: "ルームを作成", exact: true })).toBeEnabled();
    await first.getByLabel("人間の参加人数").selectOption("1");
    await first.getByRole("button", { name: "ルームを作成" }).click();
    await first.getByRole("button", { name: "このメンバーで開始" }).click();
    await expect(first.getByRole("heading", { name: "あなたの党の目標" })).toBeVisible();
    await first.getByRole("button", { name: "この試合を終了する", exact: true }).click();
    await first.getByRole("button", { name: "終了してロビーへ", exact: true }).click();
    await expect(first.getByRole("heading", { name: "政策で、街の未来をつくる。" })).toBeVisible();
    await expect(first.getByRole("button", { name: "ルームを作成", exact: true })).toBeEnabled();
    await first.getByRole("button", { name: "ルームを作成" }).click();
    await expect(first.getByRole("heading", { name: "政党の集合を待っています" })).toBeVisible();
  } finally { await host.close(); await visitor.close(); }
});
