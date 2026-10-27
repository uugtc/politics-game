import { describe, it, expect } from "vitest";
import { parseEnvelope } from "../src/commands.js";
const valid = {
  protocolVersion: 1,
  matchId: "match-1",
  commandId: "cmd-1",
  connectionEpoch: 1,
  command: { type: "ready" },
};
describe("untrusted commands", () => {
  it("accepts the closed command vocabulary", () =>
    expect(parseEnvelope(valid).success).toBe(true));
  it.each([
    { ...valid, command: { type: "giveMoney", funds: 999 } },
    { ...valid, candidateId: "other" },
    { ...valid, connectionEpoch: NaN },
    { ...valid, connectionEpoch: -1 },
    { ...valid, matchId: "../secret" },
    { ...valid, commandId: "x".repeat(9000) },
    { ...valid, command: { type: "publish", evidenceId: "" } },
    {
      ...valid,
      command: {
        type: "startAction",
        slot: "staff3",
        action: { kind: "speech" },
      },
    },
    { ...valid, expectedSlotRevision: 1.5 },
    {
      ...valid,
      command: {
        type: "startAction",
        slot: "advertising",
        action: {
          kind: "advertise",
          districtId: "station",
          issue: "transit",
          intensity: "burst",
        },
      },
    },
    {
      ...valid,
      command: {
        type: "startAction",
        slot: "candidate",
        action: { kind: "fundraise", payout: 12 },
      },
    },
  ])("rejects malformed, unknown or oversized envelopes", (v) =>
    expect(parseEnvelope(v).success).toBe(false),
  );
  it("accepts a focused advertisement and a fundraise without a client-supplied payout", () => {
    expect(
      parseEnvelope({
        ...valid,
        command: {
          type: "startAction",
          slot: "advertising",
          action: {
            kind: "advertise",
            districtId: "station",
            issue: "transit",
            intensity: "focused",
          },
        },
      }).success,
    ).toBe(true);
    expect(
      parseEnvelope({
        ...valid,
        command: {
          type: "startAction",
          slot: "candidate",
          action: { kind: "fundraise" },
        },
      }).success,
    ).toBe(true);
  });
});
