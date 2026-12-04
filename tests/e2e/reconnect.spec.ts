import { test, expect } from "@playwright/test";
import {
  createPair,
  begin,
  advance,
  status,
  latestView,
  closePair,
} from "./helpers.js";
test("reconnect resynchronizes and a second tab invalidates the previous connection", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    const before = await latestView(p.first);
    await p.first.reload();
    await expect(
      p.first.getByRole("heading", { name: "陣営の行動" }),
    ).toBeVisible();
    await expect
      .poll(async () => (await latestView(p.first))?.connectionEpoch)
      .toBeGreaterThan(before.connectionEpoch);
    const newTab = await p.a.newPage();
    await newTab.goto("/?mode=mayor");
    await expect(
      newTab.getByRole("heading", { name: "陣営の行動" }),
    ).toBeVisible();
    await expect(p.first.getByText(/接続が切れています/)).toBeVisible();
    const room = (await status(p.a.request)).rooms.find(
      (r) => r.id === p.matchId,
    )!;
    expect(room.connected).toHaveLength(2);
    await advance(p.a.request, 10);
    expect((await latestView(newTab)).phase).toBe("campaign");
  } finally {
    await closePair(p);
  }
});
test("90 seconds disconnected loses; both disconnected invalidate; voting at the same deadline wins precedence", async ({
  browser,
}) => {
  let p = await createPair(browser);
  await begin(p);
  await p.first.close();
  await expect
    .poll(
      async () =>
        (await status(p.b.request)).rooms.find((r) => r.id === p.matchId)
          ?.connected.length,
    )
    .toBe(1);
  await advance(p.b.request, 91);
  await expect(
    p.second.getByText("連続90秒の切断により対戦が終了しました。").first(),
  ).toBeVisible();
  await closePair(p);
  p = await createPair(browser);
  await begin(p);
  await p.first.close();
  await p.second.close();
  await expect
    .poll(
      async () =>
        (await status(p.a.request)).rooms.find((r) => r.id === p.matchId)
          ?.connected.length,
    )
    .toBe(0);
  await advance(p.a.request, 91);
  const resumed = await p.a.newPage();
  await resumed.goto(`/?match=${p.matchId}`);
  await expect(
    resumed.getByRole("heading", { name: "無効試合" }),
  ).toBeVisible();
  await closePair(p);
  p = await createPair(browser);
  try {
    await begin(p);
    await advance(p.a.request, 989);
    await p.first.close();
    await expect
      .poll(
        async () =>
          (await status(p.b.request)).rooms.find((r) => r.id === p.matchId)
            ?.connected.length,
      )
      .toBe(1);
    await advance(p.b.request, 91);
    await expect(
      p.second.getByRole("heading", { name: "開票結果" }),
    ).toBeVisible();
    expect((await latestView(p.second)).result.reason).toBe("vote");
  } finally {
    await closePair(p);
  }
});
