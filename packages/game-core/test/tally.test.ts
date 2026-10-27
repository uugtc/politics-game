import { it, expect } from "vitest";
import { config } from "@politics/content";
import { createMatch, tally } from "../src/index.js";
it("floors only after aggregating the entire city and ties fairly", () => {
  const s = createMatch(config, ["a", "b"], 1);
  for (const v of s.voters) {
    v.support = { a: 0.33339, b: 0.33339 };
    v.abstention = 0.33322;
  }
  const r = tally(s);
  expect(r.votes).toEqual({ a: 3333, b: 3333 });
  expect(r.winners).toEqual(["a", "b"]);
  expect(r.abstention).toBe(3332);
});
