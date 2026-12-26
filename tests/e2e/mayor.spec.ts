import { test, expect } from "@playwright/test";
import { waitQueue } from "./helpers.js";
test("mayor 2.0: pledge choice, allocations, research, secrets and final review", async ({
  browser,
  request,
}, testInfo) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  const p = await a.newPage(),
    q = await b.newPage();
  try {
    await p.goto("/?mode=mayor");
    await p.getByRole("radio", { name: "招待対戦" }).check();
    await p.getByRole("button", { name: "招待ルームを作成" }).click();
    await expect(p.getByRole("button", { name: "招待リンクをコピー" })).toBeVisible();
    const invite = await p.getByRole("textbox", { name: "招待リンク" }).inputValue();
    const matchId = new URL(invite).searchParams.get("match")!;
    await q.goto(invite);
    await expect(p.getByText("重点公約を組み立てる")).toBeVisible();
    await expect(p.getByText("保育枠・学童の拡充", { exact: true })).toBeVisible();
    await p.getByLabel("候補者名").fill("川瀬 未来");
    await p.getByRole("checkbox", { name: "学校給食の無償化" }).check();
    await p.getByRole("button", { name: "公約を確定して準備完了" }).click();
    await q.getByRole("button", { name: "公約を確定して準備完了" }).click();
    await waitQueue(request, matchId, 4);
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 2 } });
    await expect(p.getByRole("region", { name: "全市の公開支持率" })).toBeVisible();
    await expect(p.locator(".desk-score")).toContainText("川瀬 未来");
    await expect(p.getByLabel("候補者名")).toHaveCount(0);
    await expect(q.locator(".desk-score")).toContainText("川瀬 未来");
    const map = p.getByRole("region", { name: "川瀬市の選挙地図" });
    await expect(map.locator(".mayor-landscape")).toBeVisible();
    await expect(map.locator(".map-tile .choose-area")).toHaveCount(4);
    for (const tile of (await map.locator(".map-tile").all()).slice(2)) {
      const label = tile.locator(".district-label");
      const before = await label.boundingBox();
      await tile.locator(".choose-area").hover();
      expect(await label.boundingBox()).toEqual(before);
    }
    const factory = map.locator(".map-tile").filter({ hasText: "工場地区" }).locator(".choose-area");
    await factory.click();
    await expect(p.locator(".order-place")).toContainText("工場地区");
    await map.getByRole("button", { name: "工場地区の詳細" }).click();
    await expect(p.getByRole("dialog")).toContainText("全市比");
    await expect(p.getByRole("dialog")).toContainText("雇用者");
    await p.keyboard.press("Escape");
    expect(await p.locator(".campaign-orders").evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
    await expect(p.locator(".campaign-submit")).toBeInViewport({ ratio: 0.99 });
    await p.getByRole("button", { name: "候補者", exact: true }).click();
    await expect(p.locator(".campaign-submit")).toContainText("工場地区で街頭演説");
    await map.getByRole("button", { name: /^住宅地区 相手/ }).click();
    await expect(p.locator(".campaign-submit")).toContainText("住宅地区で街頭演説");
    await p.getByRole("button", { name: "派遣", exact: true }).click();
    await map.getByRole("button", { name: /^駅前地区 相手/ }).click();
    await expect(map.getByRole("button", { name: /^駅前地区 相手/ })).toHaveAttribute("aria-pressed", "true");
    await p.getByRole("button", { name: "公約調査", exact: true }).click();
    await p.getByRole("button", { name: "10人", exact: true }).click();
    await factory.click();
    await expect(p.locator(".campaign-submit")).toContainText("工場地区に10人を配置");
    await map.getByRole("button", { name: /^駅前地区 相手/ }).click();
    await expect(p.locator(".campaign-orders .order-effect")).toContainText("完了まで約60秒");
    await expect(p.getByLabel("派遣プレビュー")).toContainText("4pt");
    await p.getByRole("button", { name: /駅前地区に10人を配置/ }).click();
    await waitQueue(request, matchId);
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 5 } });
    await expect(map.getByRole("img", { name: /公約調査 10人・移動中/ })).toContainText("準備");
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 75 } });
    await map.getByRole("button", { name: "駅前地区の詳細" }).click();
    await p.getByRole("button", { name: /^関心上位/ }).click();
    await expect(p.getByRole("dialog")).toContainText("公約調査の結果");
    await expect(p.locator(".approval")).toHaveCount(3);
    await p.getByRole("button", { name: /公約を比較/ }).click();
    await expect(p.locator(".platforms article")).toHaveCount(2);
    await p.getByRole("button", { name: "施策を選ぶ" }).click();
    await expect(p.locator(".price-tag")).toHaveCount(3);
    await expect(p.locator(".interest-bar")).toHaveCount(9);
    await p.keyboard.press("Escape");
    await expect(map).toBeInViewport();
    await expect(p.getByRole("button", { name: "公約調査", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(p.getByLabel("活動の種類").locator("option:enabled")).toHaveText([
      "相手の資金調査", "相手の地域活動調査", "有権者買収",
    ]);
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 50 } });
    await p.getByRole("button", { name: "組織", exact: true }).click();
    await p.getByRole("button", { name: "地域ケア事業者協議会", exact: true }).click();
    await p.getByRole("button", { name: "地域ケア事業者協議会と秘密契約" }).click();
    await p.getByRole("button", { name: "宗教団体・川瀬共生会", exact: true }).click();
    await p.getByRole("button", { name: "宗教団体・川瀬共生会と秘密契約" }).click();
    await waitQueue(request, matchId, 2);
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 2 } });
    await expect(p.locator(".org-list").getByText("契約中", { exact: true })).toHaveCount(2);
    await p.keyboard.press("Escape");
    await q.getByRole("button", { name: "不正調査", exact: true }).click();
    await q.getByRole("button", { name: /全市の秘密資金を調査/ }).click();
    await expect(q.getByLabel("活動の種類")).toHaveValue("financeInvestigate");
    await q.getByLabel("配置人数").fill("20");
    await q.getByRole("button", { name: /全市に20人を配置/ }).click();
    await waitQueue(request, matchId);
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 55 } });
    await expect(q.locator(".city-crew")).toHaveCount(0);
    await q.getByRole("button", { name: /不正調査 [1-9]/ }).click();
    await q.getByRole("button", { name: "証拠を公表して告発" }).first().click();
    await waitQueue(request, matchId);
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 2 } });
    await expect(q.getByText("公表済み", { exact: true })).toBeVisible();
    await p.getByRole("button", { name: "派遣", exact: true }).click();
    await p.getByRole("button", { name: "地域活動", exact: true }).click();
    await p.getByLabel("配置人数").fill("30");
    await p.getByRole("button", { name: /駅前地区に30人を配置/ }).click();
    await waitQueue(request, matchId);
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 20 } });
    await p.reload();
    await map.getByRole("button", { name: /地域活動 30人・配置中/ }).click();
    await expect(p.getByLabel("地域活動の人数", { exact: true })).toBeInViewport();
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "任務 1" }).click();
    await expect(p.getByLabel("地域活動の人数", { exact: true })).toHaveValue("30");
    await p.keyboard.press("Escape");
    await expect(map.getByText("自陣営 30人", { exact: true })).toBeVisible();
    await expect(map.getByRole("img", { name: /地域活動 30人・配置中/ })).toContainText("雇用・産業");
    await p.screenshot({ path: testInfo.outputPath("desktop.png"), fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    await expect(map.locator(".mayor-landscape")).toBeVisible();
    await factory.click();
    await expect(p.locator(".order-place")).toContainText("工場地区");
    await map.getByRole("button", { name: "工場地区の詳細" }).click();
    await expect(p.getByRole("dialog")).toContainText("全市比");
    await expect(p.getByRole("dialog")).toContainText("雇用者");
    await p.keyboard.press("Escape");
    expect(await p.locator(".campaign-orders").evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
    await expect(p.locator(".campaign-submit")).toBeInViewport({ ratio: 0.99 });
    expect(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= window.innerWidth &&
          document.documentElement.scrollHeight <= window.innerHeight,
      ),
    ).toBe(true);
    await p.screenshot({ path: testInfo.outputPath("mobile.png"), fullPage: true });
    await request.post("http://127.0.0.1:3211/__test/advance", { data: { seconds: 1100 } });
    await expect(p.getByText("開票結果", { exact: true })).toBeVisible();
    await expect(p.getByText("選挙戦の振り返り", { exact: true })).toBeVisible();
  } finally {
    await Promise.allSettled([a.close(), b.close()]);
  }
});
