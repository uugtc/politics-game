import { it, expect } from "vitest";
import { campaign, command, advance } from "./helpers.js";
it("cancelling a reservation preserves the running fundraising action and its completion income", () => {
  let s = command(campaign(), {
    type: "startAction",
    slot: "candidate",
    action: { kind: "fundraise" },
  });
  s = command(s, {
    type: "queueAction",
    slot: "candidate",
    action: { kind: "recover" },
  });
  s = command(s, { type: "cancelQueue", slot: "candidate" });
  expect(s.candidates[0]!.slots.candidate.action?.kind).toBe("fundraise");
  expect(s.candidates[0]!.slots.candidate.queued).toBeNull();
  s = advance(s, 58);
  expect(s.candidates[0]!.funds).toBe(6964);
  expect(s.candidates[0]!.slots.candidate.action).toBeNull();
});
