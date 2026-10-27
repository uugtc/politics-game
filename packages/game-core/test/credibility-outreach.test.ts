import { expect, it } from "vitest";
import { campaign, command, advance, district } from "./helpers.js";

it.each(["speech", "outreach", "advertise"] as const)("low credibility slows %s understanding but preserves awareness", kind => {
  const slot = kind === "speech" ? "candidate" : kind === "outreach" ? "staff1" : "advertising";
  const base = advance(command(campaign(), { type: "startAction", slot, action: { kind, districtId: district, issue: "development" } }), 15);
  const low = structuredClone(base);
  low.candidates[0]!.credibility = 40;
  const full = advance(base, 1), reduced = advance(low, 1);
  const index = base.voters.findIndex(v => v.districtId === district);
  const before = base.voters[index]!;
  const a = full.voters[index]!;
  const b = reduced.voters[index]!;
  expect(b.awareness.a).toBe(a.awareness.a);
  const delta = a.understanding.a!.development - before.understanding.a!.development;
  expect(delta).toBeGreaterThan(0);
  expect((b.understanding.a!.development - before.understanding.a!.development) / delta).toBeCloseTo(11/12, 10);
});

it("keeps saved legacy matches finite when the new coefficient is absent", () => {
  const s = structuredClone(campaign());
  delete (s.config.balance as Partial<typeof s.config.balance>).lowCredibilityUnderstandingFloor;
  s.config.rulesVersion = "1.1.0";
  const active = command(s, { type: "startAction", slot: "staff1", action: { kind: "outreach", districtId: district, issue: "development" } });
  const result = advance(active, 35);
  expect(result.events.some(e => e.kind === "city-news")).toBe(false);
  expect(result.voters.every(v => Number.isFinite(v.support.a) && Number.isFinite(v.understanding.a!.development))).toBe(true);
});
