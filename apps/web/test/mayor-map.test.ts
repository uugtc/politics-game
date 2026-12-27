import { expect, it } from "vitest";
import { step } from "@politics/game-core";
import { mayorInput, mayorStart, mayorRun } from "../../../packages/game-core/test/mayor-helpers";
import { buildMayorView } from "../../server/src/mayor-view";
import { crewPositions } from "../src/mayor/MayorCrew";

it("moves workers and candidate on the game clock and merges arrivals", () => {
  const s = mayorStart();
  const districtId = "station-oldtown";
  const order = { type: "mayorOrder", kind: "outreach", districtId, people: 20, issue: "employment" } as const;
  const start = step(s, [
    mayorInput(s, "a", { ...order, id: "first" }),
    mayorInput(s, "a", { type: "mayorCandidate", kind: "speech", districtId, issue: "employment" }),
    mayorInput(s, "b", { ...order, id: "opponent" }),
  ]).state;
  const markers = (state: typeof s) => crewPositions(buildMayorView(state, "a"), state.elapsed);
  const initial = markers(start);
  const middle = markers(mayorRun(start, 8));
  expect(middle).toHaveLength(2);
  for (const [i, marker] of middle.entries()) {
    expect(marker.moving).toBe(true);
    expect(marker.position.x).toBeLessThan(initial[i]!.position.x);
    expect(marker.position.y).toBeLessThan(initial[i]!.position.y);
  }
  const arrived = mayorRun(start, 15);
  expect(markers(arrived).map((m) => m.text)).toEqual(["演説中", "20人"]);
  const next = step(arrived, [mayorInput(arrived, "a", { ...order, id: "second", people: 10 })]).state;
  expect(markers(next).map((m) => m.text)).toEqual(["演説中", "20人", "10人"]);
  expect(markers(mayorRun(next, 15)).map((m) => m.text)).toEqual(["演説中", "30人"]);
});

it("keeps different jobs and topics distinct and tracks citywide investigations", () => {
  const s = mayorStart(),
    districtId = "station-oldtown";
  const start = step(s, [
    mayorInput(s, "a", {
      type: "mayorOrder",
      kind: "outreach",
      people: 10,
      districtId,
      issue: "employment",
      id: "jobs",
    }),
    mayorInput(s, "a", {
      type: "mayorOrder",
      kind: "outreach",
      people: 20,
      districtId,
      issue: "housing",
      id: "homes",
    }),
    mayorInput(s, "a", { type: "mayorOrder", kind: "fundraise", people: 15, districtId, id: "fund" }),
    mayorInput(s, "a", { type: "mayorOrder", kind: "financeInvestigate", people: 10, id: "invest" }),
  ]).state;
  const state = mayorRun(start, 15);
  const units = crewPositions(buildMayorView(state, "a"), state.elapsed);
  expect(units.filter((m) => m.district === districtId).map((m) => [m.label, m.text, m.detail])).toEqual([
    ["地域活動", "10人", "雇用・産業"],
    ["地域活動", "20人", "住宅"],
    ["集金", "15人", ""],
  ]);
  expect(units.find((m) => m.kind === "financeInvestigate")).toMatchObject({
    district: null,
    detail: "残り約75秒",
  });
});

it("separates idle, preparation, repeated activity, finite work and continuing assignments", () => {
  const s = mayorStart(),
    districtId = "station-oldtown";
  const markers = (state: typeof s) => crewPositions(buildMayorView(state, "a"), state.elapsed);
  expect(markers(s)[0]!.phase).toBe("idle");
  const start = step(s, [
    mayorInput(s, "a", { type: "mayorCandidate", kind: "speech", districtId, repeat: true }),
    mayorInput(s, "a", { type: "mayorOrder", kind: "poll", id: "survey", people: 10, districtId }),
    mayorInput(s, "a", { type: "mayorOrder", kind: "fundraise", id: "fund", people: 10, districtId }),
  ]).state;
  const moving = markers(mayorRun(start, 5));
  expect(moving.every((m) => m.phase === "travel")).toBe(true);
  for (const m of moving) expect(m.progress).toBeCloseTo(1 / 3);
  const working = markers(mayorRun(start, 30));
  expect(working[0]).toMatchObject({ phase: "work", progress: 0.25 });
  expect(working.find((m) => m.kind === "poll")!.progress).toBeCloseTo(16 / 45);
  expect(working.find((m) => m.kind === "fundraise")).toMatchObject({ phase: "continuous", progress: undefined });
  const repeated = markers(mayorRun(start, 75));
  expect(repeated[0]).toMatchObject({ phase: "work", progress: 0 });
  expect(repeated.some((m) => m.kind === "poll")).toBe(false);
});
