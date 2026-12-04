import { it, expect } from "vitest";
import { mayorScenarios } from "@politics/content";
import * as core from "../src/index.js";
it("maps a childcare headline to education rather than medical care", () => {
  const config = structuredClone(mayorScenarios[2]!);
  config.news = config.news.filter(n => n.id === "services.childcare"); config.transientNews = [];
  const s = core.createMatch(config, ["a", "b"], 7); s.elapsed = 490;
  expect(core).toHaveProperty("mayorNewsBoosts");
  expect(core.mayorNewsBoosts(s).education).toBeCloseTo(.075, 8);
  expect(core.mayorNewsBoosts(s).health).toBe(0);
});
