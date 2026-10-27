import { it, expect } from "vitest";
import { step } from "../src/index.js";
import { campaign, command, advance, input } from "./helpers.js";
function eligible() {
  let s = campaign();
  s.candidates[1]!.policies = {
    development: "development.large",
    transit: "transit.maintain",
    service: "service.maintain",
  };
  return advance(s, 119);
}
it.each([false, true])(
  "investigation snapshot excludes initial receipt from same boundary regardless candidate order (%s)",
  (reverse) => {
    let s = eligible();
    const inputs = [
      input(
        s,
        {
          type: "acceptFunding",
          organizationId: s.config.organizations[0]!.id,
        },
        "b",
      ),
      input(s, {
        type: "startAction",
        slot: "staff1",
        action: { kind: "investigate", targetId: "b" },
      }),
    ];
    s = step(s, reverse ? inputs.reverse() : inputs).state;
    s = advance(s, 90);
    expect(s.candidates[0]!.evidence).toHaveLength(0);
    expect(s.candidates[0]!.investigations[0]).toMatchObject({
      through: 120,
      found: false,
    });
  },
);
it("receipt at investigation start boundary is discovered; publish penalizes once and halts future support", () => {
  let s = eligible();
  s = command(
    s,
    { type: "acceptFunding", organizationId: s.config.organizations[0]!.id },
    "b",
  );
  s = command(s, {
    type: "startAction",
    slot: "staff1",
    action: { kind: "investigate", targetId: "b" },
  });
  s = advance(s, 90);
  const e = s.candidates[0]!.evidence[0]!;
  expect(e.receiptIds).toHaveLength(1);
  expect(e.through).toBe(121);
  s = command(s, { type: "publish", evidenceId: e.id });
  expect(s.candidates[1]!.credibility).toBe(40);
  expect(s.candidates[1]!.contract?.exposed).toBe(true);
  s = command(s, { type: "publish", evidenceId: e.id });
  s = advance(s, 300);
  expect(s.candidates[1]!.credibility).toBe(40);
  expect(s.candidates[1]!.receipts).toHaveLength(1);
});
it("a survey finishing at vote stays in the review but can never change fixed votes", () => {
  let s = eligible();
  s = command(
    s,
    { type: "acceptFunding", organizationId: s.config.organizations[0]!.id },
    "b",
  );
  s = advance(s, 869);
  s = command(s, {
    type: "startAction",
    slot: "staff1",
    action: { kind: "investigate", targetId: "b" },
  });
  expect(s.elapsed).toBe(990);
  s = advance(s, 90);
  expect(s.result?.reason).toBe("vote");
  expect(s.candidates[0]!.evidence).toHaveLength(1);
  const result = s.result;
  s = command(s, {
    type: "publish",
    evidenceId: s.candidates[0]!.evidence[0]!.id,
  });
  expect(s.result).toEqual(result);
  expect(s.candidates[1]!.credibility).toBe(60);
});
it("late investigations may start even when they cannot finish", () => {
  let s = advance(campaign(), 1025);
  s = command(s, {
    type: "startAction",
    slot: "staff1",
    action: { kind: "investigate", targetId: "b" },
  });
  expect(s.candidates[0]!.slots.staff1.action?.kind).toBe("investigate");
});
