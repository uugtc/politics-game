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

test("a new order stays separate from current work and inspecting the map does not retarget it", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await editCrew(p.first);
    const editor = p.first.getByRole("region", {
      name: "候補者本人の指示",
      exact: true,
    });
    await expect(editor).toBeVisible({ timeout: 1500 });
    await editor.locator("#action-candidate").selectOption("fundraise");
    await editor.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    const current = editor.getByTestId("current-action");
    await expect(current).toContainText("資金集め");
    await editor.locator("#action-candidate").selectOption("speech");
    await editor.locator("#district-candidate").selectOption("suburban");
    await editor.locator("#issue-candidate").selectOption("transit");
    await expect(editor.getByTestId("send-order-now")).toHaveText(
      "中断して街頭演説",
    );
    await expect(editor.getByTestId("draft-order")).toContainText("住宅地区");
    await expect(current).toContainText("資金集め");
    expect((await latestView(p.first)).self.slots.candidate.action.kind).toBe(
      "fundraise",
    );
    await p.first.keyboard.press("Escape");
    await p.first
      .getByRole("region", { name: "4つの地区" })
      .getByRole("button", { name: /丘陵地区/ })
      .click();
    await editCrew(p.first);
    await expect(editor.locator("#district-candidate")).toHaveValue("suburban");
    await editor.getByTestId("send-order-queue").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await expect(editor.getByTestId("queued-order")).toContainText("住宅地区");
    const slot = (await latestView(p.first)).self.slots.candidate;
    expect(slot.action.kind).toBe("fundraise");
    expect(slot.queued).toMatchObject({
      kind: "speech",
      districtId: "suburban",
      issue: "transit",
    });
    await expect(editor.getByTestId("queued-order")).toContainText("公共交通");
    await p.first.keyboard.press("Escape");
    const crew = p.first.locator(".crew-card").first();
    await expect(crew.locator(".crew-location")).toBeInViewport({ ratio: 1 });
    await expect(crew.locator(".crew-queue")).toBeInViewport({ ratio: 1 });
  } finally {
    await closePair(p);
  }
});

test("each crew keeps its own draft and sends the selected crew's destination", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await editCrew(p.first);
    await editCrew(p.first, "スタッフ 1班");
    await p.first.locator("#district-staff1").selectOption("factory-riverside");
    await p.first.locator("#issue-staff1").selectOption("transit");
    await editCrew(p.first, "スタッフ 2班");
    await p.first.locator("#district-staff2").selectOption("hillside");
    await editCrew(p.first, "スタッフ 1班");
    await expect(p.first.locator("#district-staff1")).toHaveValue(
      "factory-riverside",
    );
    await expect(p.first.locator("#issue-staff1")).toHaveValue("transit");
    await p.first.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await expect
      .poll(
        async () =>
          (await latestView(p.first))?.self.slots.staff1.action?.districtId,
      )
      .toBe("factory-riverside");
    const v = await latestView(p.first);
    expect(v.self.slots.staff1.action).toMatchObject({
      kind: "outreach",
      districtId: "factory-riverside",
      issue: "transit",
      stage: "moving",
    });
    expect(v.self.slots.staff2.action).toBeNull();
    await editCrew(p.first, "スタッフ 2班");
    await expect(p.first.locator("#district-staff2")).toHaveValue("hillside");
  } finally {
    await closePair(p);
  }
});

test("a queued activity is visibly a single execution even when the start draft repeats", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await editCrew(p.first);
    await p.first.locator("#action-candidate").selectOption("fundraise");
    await p.first.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await p.first.locator("#action-candidate").selectOption("speech");
    await p.first.getByRole("checkbox").check();
    await p.first.getByTestId("send-order-queue").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await expect
      .poll(
        async () =>
          (await latestView(p.first))?.self.slots.candidate.queued?.repeat,
      )
      .toBe(false);
    await expect(p.first.getByTestId("send-order-queue")).toContainText("1回");
    await advance(p.a.request, 135);
    await expect
      .poll(
        async () => (await latestView(p.first))?.self.slots.candidate.action,
      )
      .toBeNull();
  } finally {
    await closePair(p);
  }
});

test("an unchanged place and action cannot interrupt the work already in progress", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await editCrew(p.first);
    const editor = p.first.getByRole("region", {
      name: "候補者本人の指示",
      exact: true,
    });
    const now = editor.getByTestId("send-order-now");
    await editor.locator("#action-candidate").selectOption("fundraise");
    await now.click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await expect(now).toBeDisabled();
    await expect(now).toHaveText("資金集めを実行中");
    await editor.locator("#action-candidate").selectOption("recover");
    await expect(now).toBeEnabled();
    await expect(now).toHaveText("中断して信頼回復");
    await editor.locator("#action-candidate").selectOption("fundraise");
    await expect(now).toBeDisabled();
    await editor.getByRole("checkbox").check();
    await expect(now).toBeEnabled();
    await expect(now).toHaveText("中断して資金集め");
    await editor.getByRole("checkbox").uncheck();
    await expect(now).toBeDisabled();
    await editor.locator("#action-candidate").selectOption("speech");
    await now.click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 16);
    await expect(editor.getByTestId("current-action")).toContainText("街頭演説");
    await expect(now).toBeDisabled();
    await expect(now).toHaveText("街頭演説を実行中");
    const district = editor.locator("#district-candidate");
    const currentDistrict = await district.inputValue();
    const otherDistrict = (
      await district.locator("option").evaluateAll((options) =>
        options.map((option) => (option as HTMLOptionElement).value),
      )
    ).find((value) => value !== currentDistrict);
    await district.selectOption(otherDistrict!);
    await expect(now).toBeEnabled();
    await expect(now).toHaveText("中断して街頭演説");
    await district.selectOption(currentDistrict);
    await expect(now).toBeDisabled();
    await editor.locator("#issue-candidate").selectOption("transit");
    await expect(now).toBeEnabled();
    await expect(now).toHaveText("中断して街頭演説");
    await editor.locator("#issue-candidate").selectOption("development");
    await expect(now).toBeDisabled();
    await expect(now).toHaveText("街頭演説を実行中");
  } finally {
    await closePair(p);
  }
});

test("during travel the UI offers arrival switching rather than reserving after a speech", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await editCrew(p.first);
    await p.first.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await p.first.locator("#action-candidate").selectOption("fundraise");
    await expect(p.first.getByTestId("send-order-queue")).toBeDisabled();
    await expect(p.first.getByTestId("send-order-now")).toHaveText(
      "到着後に資金集め",
    );
    await p.first.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    await expect(p.first.getByTestId("queued-order")).toContainText("到着後");
    expect((await latestView(p.first)).self.slots.candidate.action.stage).toBe(
      "moving",
    );
    await advance(p.a.request, 14);
    await expect(p.first.getByTestId("current-action")).toContainText(
      "資金集め",
    );
    expect(
      (await latestView(p.first)).self.slots.candidate.action,
    ).toMatchObject({ kind: "fundraise", stage: "working" });
  } finally {
    await closePair(p);
  }
});

test("focused ads publish their intensity and fundraising previews the next payout", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    await editCrew(p.first, "広告枠");
    const editor = p.first.getByRole("region", {
      name: "広告枠の指示",
      exact: true,
    });
    await editor.locator("#ad-intensity").selectOption("focused");
    await expect(editor.getByTestId("draft-order")).toContainText("集中広告");
    await expect(editor.getByTestId("draft-order")).toContainText("18pt/分");
    await expect(editor.getByTestId("draft-order")).toContainText("90秒で停止");
    await expect(editor.getByTestId("send-order-now")).toHaveText(
      "集中広告を開始",
    );
    await editor.getByTestId("send-order-now").click();
    await waitQueue(p.a.request, p.matchId);
    await advance(p.a.request, 1);
    expect(
      (await latestView(p.first)).self.slots.advertising.action,
    ).toMatchObject({
      kind: "advertise",
      intensity: "focused",
      stage: "moving",
    });
    expect(
      (await latestView(p.second)).candidates.find(
        (candidate) => candidate.advertising,
      ),
    ).toBeUndefined();
    await advance(p.a.request, 15);
    const owner = await latestView(p.first);
    const opponent = await latestView(p.second);
    expect(owner.candidates.find((c) => c.id === owner.candidateId)!.advertising)
      .toMatchObject({ intensity: "focused" });
    expect(
      opponent.candidates.find((c) => c.id === owner.candidateId)!.advertising,
    ).toMatchObject({ intensity: "focused" });
    await expect(p.second.getByText("集中広告").first()).toBeVisible();
    expect(JSON.stringify(opponent.self.slots)).not.toContain("focused");
    await p.first.keyboard.press("Escape");
    await editCrew(p.first);
    const candidate = p.first.getByRole("region", {
      name: "候補者本人の指示",
      exact: true,
    });
    await candidate.locator("#action-candidate").selectOption("fundraise");
    await expect(candidate.getByTestId("draft-order")).toContainText(
      "完了時 +12pt",
    );
    await expect(candidate.getByTestId("draft-order")).toContainText(
      "適法な個人献金",
    );
    await p.first.keyboard.press("Escape");
    await p.first.getByRole("button", { name: /資金援助を開く/ }).click();
    await expect(p.first.getByText("未申告の団体資金援助")).toBeVisible();
  } finally {
    await closePair(p);
  }
});
