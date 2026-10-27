import { test, expect } from "@playwright/test";
import { createPair, begin, closePair, editCrew } from "./helpers.js";
test("keyboard can select districts and labeled controls fit the desktop viewport", async ({
  browser,
}) => {
  const p = await createPair(browser);
  try {
    await begin(p);
    const districts = p.first.getByRole("region", { name: "4つの地区" });
    const first = districts.getByRole("button").first();
    await first.focus();
    await p.first.keyboard.press("Enter");
    await expect(first).toHaveAttribute("aria-pressed", "true");
    await editCrew(p.first);
    await expect(p.first.locator("#action-candidate")).toHaveAccessibleName(
      "活動を選ぶ",
    );
    await expect(p.first.locator("#issue-candidate")).toHaveAccessibleName(
      "訴える争点",
    );
    await p.first.keyboard.press("Escape");
    expect(
      await p.first.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(
      p.first.getByText("接戦", { exact: true }).first(),
    ).toBeVisible();
    await p.first.getByRole("button", { name: /資金援助を開く/ }).click();
    await expect(
      p.first.getByRole("dialog", { name: "資金援助" }),
    ).toBeVisible();
    await p.first.keyboard.press("Escape");
    const clock = p.first.locator(".campaign-clock");
    const bounds = await clock.boundingBox();
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(720);
    const crew = p.first.locator(".crew-roster").getByRole("button");
    expect(await crew.count()).toBe(4);
    for (const button of await crew.all()) {
      await button.focus();
      await p.first.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(p.first.getByTestId("send-order-now")).toBeEnabled();
      await p.first.keyboard.press("Escape");
    }
  } finally {
    await closePair(p);
  }
});
