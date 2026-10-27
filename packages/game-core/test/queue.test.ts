import { it, expect } from "vitest";
import { step } from "../src/index.js";
import { campaign, command, advance, district, input } from "./helpers.js";
it("rejects an impossible after-completion reservation for an indefinite activity", () => {
  let s = command(campaign(), {
    type: "startAction",
    slot: "staff1",
    action: { kind: "outreach", districtId: district, issue: "transit" },
  });
  s = advance(s, 15);
  const r = step(s, [
    input(s, {
      type: "queueAction",
      slot: "staff1",
      action: { kind: "poll", districtId: district },
    }),
  ]);
  expect(r.results[0]!.status).toBe("rejected");
  expect(r.results[0]!.code).toBe("continuous_action");
});
