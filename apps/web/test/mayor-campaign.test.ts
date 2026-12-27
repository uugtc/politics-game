import { contenders, headerContenders } from "../src/mayor/contenders";
import { expect, it } from "vitest";
import { step } from "@politics/game-core";
import { mayorInput, mayorStart, mayorRun } from "../../../packages/game-core/test/mayor-helpers";
import { buildMayorView } from "../../server/src/mayor-view";
import { resourceChanges, cityOutlook, previewOrder, staffing, contactPreview, demographicProfile, orderDuration } from "../src/mayor/campaign";
import { fundsTone, credibilityTone, timerTone } from "../src/mayor/stockTone";

const districtId = "station-oldtown";
it("weights the public outlook by population before rounding independently of viewer", () => {
  const v = buildMayorView(mayorStart(), "a");
  for (const d of v.districts) {
    d.support = { a: d.id === "suburban" ? .604 : .204, b: .3 };
    d.abstention = 1 - d.support.a - .3;
  }
  expect(cityOutlook(v,59)).toEqual({ at: 30, shares: { a:324, b:300 }, undecided: 376 });
  v.self.id = "b";
  expect(cityOutlook(v,60)).toEqual({ at: 60, shares: { a:324, b:300 }, undecided: 376 });
});
it("keeps public support unchanged until the next 30 second boundary", () => {
  const s = mayorStart();
  const initial = cityOutlook(buildMayorView(s,"a"),0);
  const next = step(s,[mayorInput(s,"a",{type:"mayorOrder", id:"one", kind:"outreach", people:100, districtId, issue:"employment"})]).state;
  expect(cityOutlook(buildMayorView(mayorRun(next,28),"a"),29)).toEqual(initial);
});
it("accounts for personnel in transit, free fundraising and a resumed investigation", () => {
  const s = mayorStart();
  const v = buildMayorView(s,"a");
  expect(previewOrder(v,"fundraise",districtId,"employment",10).perMinute).toBe(0);
  expect(previewOrder(v,"financeInvestigate",districtId,"employment",10)).toMatchObject({delay:0,upfront:10});
  expect(previewOrder(v,"poll",districtId,"employment",20)).toMatchObject({delay:15,upfront:4,perMinute:.8});
  const next = step(s,[mayorInput(s,"a",{type:"mayorOrder", id:"one", kind:"poll", people:20, districtId})]).state;
  expect(staffing(buildMayorView(next,"a"),next.elapsed)).toEqual({free:80,total:100,assigned:20});
  const stopped = step(next,[mayorInput(next,"a",{type:"mayorStop",id:"one"})]).state;
  expect(previewOrder(buildMayorView(stopped,"a"),"poll",districtId,"employment",20).upfront).toBe(0);
});
it("does not double-charge an existing ad slot", () => {
  const s = mayorStart();
  const next = step(s,[mayorInput(s,"a",{type:"mayorOrder",id:"ad",kind:"advertise",people:10,districtId,issue:"employment"})]).state;
  const v = buildMayorView(next,"a");
  expect(previewOrder(v,"advertise",districtId,"employment",10).perMinute).toBe(.4);
  expect(previewOrder(v,"advertise",districtId,"transit",10).perMinute).toBe(6.4);
});

it("compares a district to the whole city's population-weighted profile", () => {
  const view = buildMayorView(mayorStart(), "a");
  const profiles = view.districts.map(d => demographicProfile(view, d));
  for (const profile of profiles) {
    expect(profile.standout.gap).toBeGreaterThan(0);
    expect(profile.standout.gap).toBe(Math.max(profile.employees.gap, ...profile.breakdown.flat().map(g => g.gap)));
  }
  const traits = Object.fromEntries(view.districts.map((d, i) => [d.id, profiles[i]!.standout.label]));
  expect(traits).toEqual({ "station-oldtown": "賃貸", "factory-riverside": "雇用者", suburban: "子育て世帯", hillside: "高齢層" });
});

it("matches 60 active ticks without endorsements and only reveals the requesting side's averages", () => {
  const s = mayorStart(), view = buildMayorView(s, "a");
  const estimate = contactPreview(view, districtId, "employment", "outreach", 20);
  const sent = step(s, [mayorInput(s,"a",{type:"mayorOrder", districtId, issue:"employment", people:20, kind:"outreach", id:"reach"})]).state;
  const after = mayorRun(sent, view.catalog.movement + 59);
  const district = (who: string) => buildMayorView(after, who).districts.find(d => d.id === districtId)!;
  const a = district("a").selfReach, b = district("b").selfReach;
  expect(a.awareness).toBeCloseTo(.25 + .75 * estimate.after.awareness, 3);
  expect(a.understanding.employment).toBeCloseTo(.25 + .75 * estimate.after.understanding, 3);
  expect(a.understanding.housing).toBe(.25);
  expect(b.awareness).toBe(.25);
  expect(b.understanding.employment).toBe(.25);
  expect(buildMayorView(after,"b").self.polls).toEqual([]);
});

it("distinguishes issue saturation, shared ad slots and replacing a candidate's speech", () => {
  const s = mayorStart();
  const sent = step(s, [
    mayorInput(s,"a",{type:"mayorOrder",districtId,issue:"employment",people:5,kind:"advertise",id:"ad"}),
    mayorInput(s,"a",{type:"mayorCandidate",districtId,issue:"employment",kind:"speech",repeat:true}),
  ]).state;
  const view = buildMayorView(sent,"a");
  const same = contactPreview(view,districtId,"employment","advertise",10);
  expect(same.before).toEqual(same.after);
  const different = contactPreview(view,districtId,"transit","advertise",10);
  expect(different.after.understanding).toBeGreaterThan(0);
  const switched = contactPreview(view,districtId,"transit","speech",1);
  expect(switched.before.awareness).toBe(switched.after.awareness);
  expect(switched.after.understanding).toBeGreaterThan(switched.before.understanding);
  const funds = contactPreview(view,districtId,"employment","fundraise",20);
  expect(funds.after.fundraising).toBeCloseTo(1 - Math.exp(-.3));
  expect(funds.before.fundraising).toBe(0);
});

it("credits progress when merging polls and respects investigation and bribery minima", () => {
  const s = mayorStart();
  const sent = step(s,[mayorInput(s,"a",{type:"mayorOrder",id:"one",districtId,kind:"poll",people:10})]).state;
  const view = buildMayorView(mayorRun(sent,24),"a");
  expect(orderDuration(view,"poll",districtId,10)).toEqual({ people:20, seconds:18 });
  expect(orderDuration(view,"financeInvestigate",districtId,100).seconds).toBe(30);
  expect(orderDuration(view,"bribe",districtId,100).seconds).toBe(30);
});

it("includes every candidate and keeps each seat stable across changes of leader and viewer", () => {
  const v = buildMayorView(mayorStart(), "a");
  v.candidates.push({ ...v.candidates[0]!, id: "c", name: "候補3" });
  for (const d of v.districts) {
    d.support = { a: .25, b: .22, c: d.id === "suburban" ? .44 : .24 };
    d.abstention = 1 - d.support.a - d.support.b - d.support.c;
  }
  expect(cityOutlook(v,60)).toEqual({ at:60, shares:{a:250,b:220,c:300}, undecided:230 });
  const initial = contenders(v);
  expect(initial.map(c => c.label)).toEqual(["自分", "候補2", "候補3"]);
  expect(new Set(initial.map(c => c.color)).size).toBe(3);
  v.self.id = "c";
  for (const d of v.districts) [d.support.a,d.support.c] = [d.support.c!,d.support.a!];
  expect(contenders(v).map(c => [c.id,c.color])).toEqual(initial.map(c => [c.id,c.color]));
  expect(contenders(v).map(c => c.label)).toEqual(["候補1", "候補2", "自分"]);
});

it("puts the viewer first in the header without changing seat colours", () => {
  const v = buildMayorView(mayorStart(), "a");
  v.candidates.push({ ...v.candidates[0]!, id: "c", name: "候補3" });
  const seats = contenders(v);
  expect(headerContenders(v).map(c => [c.id, c.color, c.seat])).toEqual(
    seats.map(c => [c.id, c.color, c.seat]),
  );
  v.self.id = "c";
  expect(headerContenders(v).map(c => c.id)).toEqual(["c", "a", "b"]);
  expect(headerContenders(v).map(c => [c.color, c.seat])).toEqual([
    [seats[2]!.color, 3],
    [seats[0]!.color, 1],
    [seats[1]!.color, 2],
  ]);
});

it("marks funds, credibility and remaining time with the agreed warning bands", () => {
  expect(fundsTone(20)).toBe("ok");
  expect(fundsTone(19.9)).toBe("warn");
  expect(fundsTone(10)).toBe("warn");
  expect(fundsTone(9.9)).toBe("low");
  expect(credibilityTone(50)).toBe("ok");
  expect(credibilityTone(49)).toBe("warn");
  expect(credibilityTone(25)).toBe("warn");
  expect(credibilityTone(24)).toBe("low");
  expect(timerTone(181)).toBe("ok");
  expect(timerTone(180)).toBe("warn");
  expect(timerTone(61)).toBe("warn");
  expect(timerTone(60)).toBe("low");
});

it("reserves an equal undecided share before the first district report for any roster size", () => {
  const s = mayorStart();
  const city = s.mayor!;
  city.outlook.districts = [];
  expect(buildMayorView(s, "a").districts[0]!.abstention).toBe(1 / 3);
  // A synthetic public view only. Do not run a three-player simulation.
  city.candidates.push({ ...city.candidates[1]!, id: "c" });
  s.candidates.push({ ...s.candidates[1]!, id: "c", name: "候補3" });
  for (const district of buildMayorView(s, "a").districts) {
    expect(district.support).toEqual({ a: .25, b: .25, c: .25 });
    expect(district.abstention).toBe(.25);
  }
});

it("highlights significant net resource changes without counting routine upkeep or reconnects", () => {
  const base = { elapsed: 45, funds: 95.7, credibility: 60 };
  expect(resourceChanges(base, { ...base, elapsed: 46, funds: 95.6 })).toEqual([]);
  expect(resourceChanges(base, { ...base, elapsed: 46, funds: 90.7, credibility: 55 })).toEqual([
    { name: "資金", delta: -5, unit: "pt" }, { name: "信用", delta: -5, unit: "" },
  ]);
  expect(resourceChanges(base, { ...base, elapsed: 46, funds: 107.7 })[0]?.delta).toBe(12);
  expect(resourceChanges(base, { ...base, elapsed: 90, funds: 140 })).toEqual([]);
});
