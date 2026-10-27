import { it, expect } from "vitest";
import { campaign, advance } from "./helpers.js";
it("seeded news starts at eight minutes and transitions over 120 seconds", () => {
  let s = advance(campaign(), 479);
  expect(s.newsId).toBeNull();
  s = advance(s, 1);
  expect(s.newsId).not.toBeNull();
  expect(s.newsProgress).toBe(0);
  s = advance(s, 60);
  expect(s.newsProgress).toBe(0.5);
  s = advance(s, 60);
  expect(s.newsProgress).toBe(1);
  expect(advance(campaign(), 600)).toEqual(s);
});

it("publishes repeatable city headlines without changing voter state or important news", () => {
  const s = advance(campaign(), 90);
  expect(s.events.filter(e => e.kind === "city-news")).toHaveLength(3);
  expect(s.newsId).toBeNull();
  expect(s.newsProgress).toBe(0);
  expect(s.voters.every(v => Object.values(v.awareness).every(a => a === 0.25))).toBe(true);
  expect(advance(campaign(), 90).events).toEqual(s.events);
});
