import { describe, it, expect } from "vitest";
import { FixedClock } from "../src/clock.js";
describe("fixed clock", () => {
  it("counts actual monotonic time and carries fractions", () => {
    let now = 0,
      count = 0,
      stalls = 0;
    const clock = new FixedClock(
      () => count++,
      () => stalls++,
      () => now,
    );
    now = 2300;
    clock.pump();
    expect(count).toBe(2);
    now = 3000;
    clock.pump();
    expect(count).toBe(3);
    expect(stalls).toBe(0);
  });
  it("invalidates at five seconds instead of accepting a burst", () => {
    let now = 0,
      count = 0,
      stalls = 0;
    const clock = new FixedClock(
      () => count++,
      () => stalls++,
      () => now,
    );
    now = 5000;
    clock.pump();
    expect(count).toBe(0);
    expect(stalls).toBe(1);
    now = 6000;
    clock.pump();
    expect(count).toBe(1);
  });
});
