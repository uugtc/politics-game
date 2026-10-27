import { expect, it } from "vitest";
import { campaign, command, advance, district } from "./helpers.js";

it("keeps the investigating crew on the private completion notice, including no evidence", () => {
  let s = command(campaign(), { type: "startAction", slot: "staff2", action: { kind: "investigate", targetId: "b" } });
  s = advance(s, 90);
  const notice = s.candidates[0]!.notifications.find(n => n.kind === "investigate");
  expect(notice?.details?.slotId).toBe("staff2");
  expect(s.candidates[0]!.investigations[0]?.found).toBe(false);
  expect(s.candidates[1]!.notifications).toHaveLength(0);
});
it("records a lightweight speech completion without marking travel as completion", () => {
  let s = command(campaign(), { type: "startAction", slot: "candidate", action: { kind: "speech", districtId: district, issue: "development" } });
  s = advance(s, 15);
  expect(s.candidates[0]!.notifications.some(n => n.kind === "complete")).toBe(false);
  s = advance(s, 60);
  expect(s.candidates[0]!.notifications.find(n => n.kind === "complete")?.details?.slotId).toBe("candidate");
});
