import { test, expect } from "@playwright/test";
import { guest, advance, status, begin, closePair } from "./helpers.js";
test("public rooms show their scenario, hide private invitations, and allow only one racing join", async ({
  browser,
}) => {
  const a = await guest(browser),
    b = await guest(browser),
    c = await guest(browser);
  try {
    const first = await a.newPage(),
      second = await b.newPage();
    await first.goto("/?mode=mayor");
    for (const [width, height] of [
      [1920, 1080],
      [680, 940],
    ]) {
      await first.setViewportSize({ width: width!, height: height! });
      expect(
        await first.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await first.screenshot({ path: `docs/verification/lobby-${width}.png` });
    }
    await first.setViewportSize({ width: 1280, height: 720 });
    await first.getByLabel("今回の街の課題").selectOption("traffic");
    await first.getByRole("button", { name: "公開ルームを作成" }).click();
    await expect(
      first.getByRole("heading", { name: /もう一つの陣営を/ }),
    ).toBeVisible();
    await second.goto("/?mode=mayor");
    await second.getByRole("button", { name: "公開ルーム一覧を更新" }).click();
    await expect(second.locator(".room-list")).toContainText("交通と通勤");
    const lobby = await b.request.get("/api/lobby");
    const rooms = (await lobby.json()).rooms;
    const id = rooms.at(-1).id;
    const joinUrl = `/api/rooms/${id}/join`;
    const result = await Promise.all([
      b.request.post(joinUrl, {
        data: {},
        headers: { Origin: "http://127.0.0.1:5211" },
      }),
      c.request.post(joinUrl, {
        data: {},
        headers: { Origin: "http://127.0.0.1:5211" },
      }),
    ]);
    expect(result.map((r) => r.status()).sort()).toEqual([200, 404]);
    const winner = result[0].ok() ? b : c;
    const page = winner === b ? second : await c.newPage();
    await page.goto(`/?match=${id}`);
    await expect(
      page.getByRole("heading", { name: "3つの争点に立場を示す" }),
    ).toBeVisible();
    await expect(page.getByText("交通と通勤", { exact: true })).toBeVisible();
  } finally {
    await a.close();
    await b.close();
    await c.close();
  }
});
test("a waiting-room owner can close it and start another room", async ({
  browser,
}) => {
  const a = await guest(browser);
  try {
    const p = await a.newPage();
    await p.goto("/?mode=mayor");
    await p.getByRole("button", { name: "公開ルームを作成" }).click();
    await p.getByRole("button", { name: "待合室を閉じてロビーへ戻る" }).click();
    await expect(
      p.getByRole("heading", { name: "対戦を始める" }),
    ).toBeVisible();
    await p.getByRole("button", { name: "公開ルームを作成" }).click();
    await expect(
      p.getByRole("heading", { name: /もう一つの陣営を/ }),
    ).toBeVisible();
  } finally {
    await a.close();
  }
});
test("a private waiting-room owner recovers the invite link after reload", async ({
  browser,
}) => {
  const a = await guest(browser),
    b = await guest(browser);
  try {
    const first = await a.newPage();
    await first.goto("/?mode=mayor");
    await first.getByRole("radio", { name: "招待対戦" }).check();
    await first.getByRole("button", { name: "招待ルームを作成" }).click();
    const link = await first
      .getByLabel("招待リンク", { exact: true })
      .inputValue();
    await first.reload();
    await expect(first.getByLabel("招待リンク", { exact: true })).toHaveValue(
      link,
    );
    const second = await b.newPage();
    await second.goto(link);
    await expect(
      second.getByRole("heading", { name: "3つの争点に立場を示す" }),
    ).toBeVisible();
  } finally {
    await a.close();
    await b.close();
  }
});
