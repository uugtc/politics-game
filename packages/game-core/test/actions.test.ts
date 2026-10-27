import { describe, it, expect } from "vitest";
import { step } from "../src/index.js";
import { campaign, command, advance, district, input } from "./helpers.js";
describe("timed actions", () => {
  it("moves for 15 seconds then gives 60 seconds of speech, charging once", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "candidate",
      action: { kind: "speech", districtId: district, issue: "transit" },
    });
    expect(s.candidates[0]!.slots.candidate.action?.stage).toBe("moving");
    s = advance(s, 14);
    expect(s.candidates[0]!.slots.candidate.action?.stage).toBe("moving");
    s = advance(s, 1);
    expect(s.candidates[0]!.slots.candidate.action?.stage).toBe("working");
    s = advance(s, 59);
    expect(s.candidates[0]!.slots.candidate.action?.kind).toBe("speech");
    s = advance(s, 1);
    expect(s.candidates[0]!.slots.candidate.action).toBeNull();
    expect(s.candidates[0]!.funds).toBe(6000 + 76 * 4 - 120);
  });
  it("movement cannot be cancelled to teleport or work early", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "candidate",
      action: { kind: "speech", districtId: district, issue: "transit" },
    });
    s = advance(s, 4);
    s = command(s, {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    expect(s.candidates[0]!.slots.candidate.action?.stage).toBe("moving");
    s = advance(s, 9);
    expect(s.candidates[0]!.slots.candidate.action?.stage).toBe("moving");
    s = advance(s, 1);
    expect(s.candidates[0]!.slots.candidate.action?.kind).toBe("fundraise");
  });
  it("fundraising pays only at completion and queued action cancels repetition", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise", repeat: true },
    });
    s = command(s, {
      type: "queueAction",
      slot: "candidate",
      action: { kind: "recover" },
    });
    s = advance(s, 58);
    expect(s.candidates[0]!.funds).toBe(6000 + 60 * 4);
    s = advance(s, 1);
    expect(s.candidates[0]!.slots.candidate.action?.kind).toBe("recover");
    expect(s.candidates[0]!.funds).toBe(6000 + 61 * 4 + 720 - 360);
  });
  it("stopping a paid investigation keeps the upfront charge but loses results", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "staff1",
      action: { kind: "investigate", targetId: "b" },
    });
    s = command(s, { type: "stopAction", slot: "staff1" });
    s = advance(s, 100);
    expect(s.candidates[0]!.evidence).toEqual([]);
    expect(s.candidates[0]!.investigations).toEqual([]);
    expect(s.candidates[0]!.funds).toBe(6000 + 102 * 4 - 600);
  });
  it("rejects duplicate same-target surveys on two staff slots", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "staff1",
      action: { kind: "poll", districtId: district },
    });
    const r = step(s, [
      input(s, {
        type: "startAction",
        slot: "staff2",
        action: { kind: "poll", districtId: district },
      }),
    ]);
    expect(r.results[0]!.status).toBe("rejected");
    expect(r.state.candidates[0]!.slots.staff2.action).toBeNull();
  });
  it("stops all continuous actions together when funds cannot pay the combined charge", () => {
    let s = campaign();
    s.config = structuredClone(s.config);
    s.config.balance.baseIncomePerMinute = 0;
    s = command(s, {
      type: "startAction",
      slot: "staff1",
      action: { kind: "outreach", districtId: district, issue: "transit" },
    });
    s = command(s, {
      type: "startAction",
      slot: "advertising",
      action: { kind: "advertise", districtId: district, issue: "transit" },
    });
    s = advance(s, 15);
    s.candidates[0]!.funds = 7;
    s = advance(s, 1);
    expect(s.candidates[0]!.slots.staff1.action).toBeNull();
    expect(s.candidates[0]!.slots.advertising.action).toBeNull();
    s = command(s, {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    s = advance(s, 60);
    expect(s.candidates[0]!.funds).toBe(727);
    expect(s.candidates[0]!.slots.staff1.action).toBeNull();
  });
  it("policy changes complete after 60 seconds with credit loss and halved understanding", () => {
    let s = campaign();
    const p = {
      ...s.candidates[0]!.policies,
      development: "development.preserve",
    };
    s = command(s, { type: "changePolicies", policies: p });
    s = advance(s, 59);
    expect(s.candidates[0]!.policies.development).not.toBe(p.development);
    s = advance(s, 1);
    expect(s.candidates[0]!.policies).toEqual(p);
    expect(s.candidates[0]!.credibility).toBe(55);
    expect(s.voters[0]!.understanding.a!.development).toBe(0.125);
  });
  it("rejects incompatible slots and over-budget policies without spending", () => {
    let s = campaign();
    const r = step(s, [
      input(s, {
        type: "startAction",
        slot: "advertising",
        action: { kind: "fundraise" },
      }),
      input(s, {
        type: "changePolicies",
        policies: {
          development: "development.large",
          transit: "transit.expand",
          service: "service.care",
        },
      }),
    ]);
    expect(r.results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  });
});
