import { describe, it, expect } from "vitest";
import { step, projectedChainPayout, projectedStartPayout } from "../src/index.js";
import { campaign, command, advance, district, input } from "./helpers.js";
import type { MatchState } from "../src/types.js";

const payouts = (s: MatchState) =>
  s.events
    .filter((event) => event.kind === "fundraise")
    .map((event) => event.details?.payout);

const awareness = (s: MatchState) =>
  s.voters.find((voter) => voter.districtId === district)!.awareness.a!;

describe("focused advertisements", () => {
  it("prepares without billing, charges the higher rate only while on air, then stops", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "advertising",
      action: {
        kind: "advertise",
        districtId: district,
        issue: "transit",
        intensity: "focused",
      },
    });
    expect(s.candidates[0]!.slots.advertising.action?.stage).toBe("moving");
    const prepared = s.candidates[0]!.funds;
    s = advance(s, 14);
    expect(s.candidates[0]!.slots.advertising.action?.stage).toBe("moving");
    expect(s.candidates[0]!.funds - prepared).toBe(14 * 4);
    expect(awareness(s)).toBe(awareness(campaign()));
    s = advance(s, 1);
    const air = s.candidates[0]!.slots.advertising.action!;
    expect(air.stage).toBe("working");
    expect(air.endsAt).toBe(s.elapsed + 90);
    const funds = s.candidates[0]!.funds;
    const before = awareness(s);
    s = advance(s, 1);
    expect(s.candidates[0]!.funds - funds).toBe(4 - 18);
    expect(awareness(s)).toBeGreaterThan(before);
    s = advance(s, 88);
    expect(s.candidates[0]!.slots.advertising.action?.stage).toBe("working");
    s = advance(s, 1);
    expect(s.candidates[0]!.slots.advertising.action).toBeNull();
    expect(s.events.some((event) => event.message.includes("停止"))).toBe(
      true,
    );
    expect(
      s.events.some((event) => event.message.includes("通常広告")),
    ).toBe(false);
  });

  it("keeps an omitted intensity on the existing continuous rate", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "advertising",
      action: { kind: "advertise", districtId: district, issue: "transit" },
    });
    s = advance(s, 15);
    expect(s.candidates[0]!.slots.advertising.action?.endsAt).toBeNull();
    const funds = s.candidates[0]!.funds;
    s = advance(s, 1);
    expect(s.candidates[0]!.funds - funds).toBe(4 - 6);
    s = advance(s, 30);
    expect(s.candidates[0]!.slots.advertising.action?.stage).toBe("working");
  });

  it("gives a focused ad more contact than a standard ad, with a smaller second-second gain", () => {
    const run = (intensity?: "focused") => {
      let s = command(campaign(), {
        type: "startAction",
        slot: "advertising",
        action: {
          kind: "advertise",
          districtId: district,
          issue: "transit",
          ...(intensity ? { intensity } : {}),
        },
      });
      s = advance(s, 15);
      const start = awareness(s);
      s = advance(s, 1);
      const first = awareness(s) - start;
      s = advance(s, 1);
      return { first, second: awareness(s) - start - first };
    };
    const standard = run();
    const focused = run("focused");
    expect(focused.first).toBeGreaterThan(standard.first);
    expect(focused.second).toBeLessThan(focused.first);
  });

  it("charges only the seconds already aired when a focused ad is stopped or replaced", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "advertising",
      action: {
        kind: "advertise",
        districtId: district,
        issue: "transit",
        intensity: "focused",
      },
    });
    s = advance(s, 15);
    const aired = s.candidates[0]!.funds;
    s = advance(s, 10);
    expect(s.candidates[0]!.funds - aired).toBe(10 * (4 - 18));
    s = command(s, { type: "stopAction", slot: "advertising" });
    const stopped = s.candidates[0]!.funds;
    s = advance(s, 5);
    expect(s.candidates[0]!.slots.advertising.action).toBeNull();
    expect(s.candidates[0]!.funds - stopped).toBe(5 * 4);

    s = command(s, {
      type: "startAction",
      slot: "advertising",
      action: {
        kind: "advertise",
        districtId: district,
        issue: "service",
        intensity: "standard",
      },
    });
    expect(s.candidates[0]!.slots.advertising.action?.stage).toBe("moving");
    const preparing = s.candidates[0]!.funds;
    s = advance(s, 1);
    expect(s.candidates[0]!.funds - preparing).toBe(4);
  });

  it("starts a queued advertisement after the focused ad stops, including a new preparation", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "advertising",
      action: {
        kind: "advertise",
        districtId: district,
        issue: "transit",
        intensity: "focused",
      },
    });
    s = advance(s, 15);
    s = command(s, {
      type: "queueAction",
      slot: "advertising",
      action: {
        kind: "advertise",
        districtId: district,
        issue: "service",
        intensity: "standard",
      },
    });
    s = advance(s, 90);
    const next = s.candidates[0]!.slots.advertising.action!;
    expect(next.issue).toBe("service");
    expect(next.intensity ?? "standard").toBe("standard");
    expect(next.stage).toBe("moving");
  });

  it("rejects an intensity on actions other than advertising", () => {
    const s = campaign();
    const result = step(s, [
      input(s, {
        type: "startAction",
        slot: "candidate",
        action: { kind: "fundraise", intensity: "focused" },
      }),
    ]);
    expect(result.results[0]!.status).toBe("rejected");
    expect(result.results[0]!.code).toBe("invalid_intensity");
  });
});

describe("fundraising yield", () => {
  it("pays the full amount once, then 9 and 6 when repeated immediately, and stays at the floor", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise", repeat: true },
    });
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(12);
    s = advance(s, 60);
    expect(payouts(s)).toEqual([12]);
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(9);
    s = advance(s, 60);
    expect(payouts(s)).toEqual([12, 9]);
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(6);
    s = advance(s, 60);
    expect(payouts(s)).toEqual([12, 9, 6]);
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(6);
    s = advance(s, 60);
    expect(payouts(s)).toEqual([12, 9, 6, 6]);
  });

  it("locks the chain payout shown before the running action finishes", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    s = command(s, {
      type: "queueAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    const candidate = s.candidates[0]!;
    const action = candidate.slots.candidate.action!;
    expect(
      projectedChainPayout(
        candidate,
        s.config.balance,
        action.endsAt!,
        s.elapsed,
      ),
    ).toBe(9);
    s = advance(s, 60);
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(9);
  });

  it("uses the recovered amount when an order starts on the second recovery completes", () => {
    let s = campaign();
    s.candidates[0]!.fundraiseFatigue = 1;
    s.candidates[0]!.fundraiseRecoverProgress = 179;
    expect(projectedStartPayout(s.candidates[0]!, s.config.balance)).toBe(12);
    s = command(s, {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(12);
  });

  it("does not let recovery during a fundraise change the amount already locked", () => {
    let s = campaign();
    s.candidates[0]!.fundraiseFatigue = 1;
    s.candidates[0]!.fundraiseRecoverProgress = 170;
    s = command(s, {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(9);
    s = advance(s, 60);
    expect(payouts(s)).toEqual([9]);
  });

  it("recovers one step after 180 idle seconds and does not reset when stopped or disconnected", () => {
    let s = command(campaign(), {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise", repeat: true },
    });
    s = advance(s, 30);
    s = command(s, { type: "stopAction", slot: "candidate" });
    expect(payouts(s)).toEqual([]);
    expect(s.candidates[0]!.fundraiseFatigue).toBe(0);
    s = command(s, {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    s = advance(s, 60);
    expect(s.candidates[0]!.fundraiseFatigue).toBe(1);
    s = step(s, [
      {
        candidateId: "a",
        commandId: "disconnect",
        applyAt: s.elapsed + 1,
        command: { type: "connection", connected: false },
      },
    ]).state;
    s = step(s, [
      {
        candidateId: "a",
        commandId: "reconnect",
        applyAt: s.elapsed + 1,
        command: { type: "connection", connected: true },
      },
    ]).state;
    expect(s.candidates[0]!.fundraiseFatigue).toBe(1);
    s = advance(s, 180);
    expect(s.candidates[0]!.fundraiseFatigue).toBe(0);
    s = command(s, {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(12);
  });

  it("keeps the two candidates on independent yields", () => {
    let s = command(
      campaign(),
      {
        type: "startAction",
        slot: "candidate",
        action: { kind: "fundraise", repeat: true },
      },
      "a",
    );
    s = command(
      s,
      {
        type: "startAction",
        slot: "candidate",
        action: { kind: "fundraise" },
      },
      "b",
    );
    s = advance(s, 60);
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(9);
    expect(s.candidates[1]!.slots.candidate.action).toBeNull();
    expect(
      s.events.find(
        (event) => event.kind === "fundraise" && event.candidateId === "b",
      )?.details?.payout,
    ).toBe(12);
  });

  it("treats a saved candidate without fatigue fields as full yield", () => {
    let s = campaign();
    delete (s.candidates[0] as { fundraiseFatigue?: number }).fundraiseFatigue;
    delete (s.candidates[0] as { fundraiseRecoverProgress?: number })
      .fundraiseRecoverProgress;
    s = command(s, {
      type: "startAction",
      slot: "candidate",
      action: { kind: "fundraise" },
    });
    expect(s.candidates[0]!.slots.candidate.action?.payout).toBe(12);
  });
});
