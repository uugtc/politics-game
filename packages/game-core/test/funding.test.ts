import { it, expect } from "vitest";
import { step } from "../src/index.js";
import { campaign, command, advance, input } from "./helpers.js";
function eligible() {
  let s = campaign();
  for (const c of s.candidates)
    c.policies = {
      development: "development.large",
      transit: "transit.maintain",
      service: "service.maintain",
    };
  return advance(s, 119);
}
it("same organization independently supports both candidates; only one contract each", () => {
  let s = eligible();
  const org = s.config.organizations[0]!.id;
  let r = step(s, [
    input(s, { type: "acceptFunding", organizationId: org }),
    input(s, { type: "acceptFunding", organizationId: org }, "b"),
  ]);
  s = r.state;
  expect(s.candidates.map((c) => c.receipts.length)).toEqual([1, 1]);
  expect(s.candidates.map((c) => c.funds)).toEqual([7380, 7380]);
  r = step(s, [input(s, { type: "acceptFunding", organizationId: org })]);
  expect(r.results[0]!.status).toBe("rejected");
  s = advance(s, 240);
  expect(s.candidates.map((c) => c.receipts.length)).toEqual([3, 3]);
});
it("policy condition departure on payment boundary cancels payment; past receipts remain", () => {
  let s = eligible();
  s = command(s, {
    type: "acceptFunding",
    organizationId: s.config.organizations[0]!.id,
  });
  s = advance(s, 59);
  s = command(s, {
    type: "changePolicies",
    policies: {
      ...s.candidates[0]!.policies,
      development: "development.phased",
    },
  });
  s = advance(s, 60);
  expect(s.elapsed).toBe(240);
  expect(s.candidates[0]!.receipts).toHaveLength(1);
  expect(s.candidates[0]!.contract?.stopped).toBe(true);
});
