import { config } from "@politics/content";
import { it, expect } from "vitest";
import { step, createMatch } from "../src/index.js";
import { campaign, command, advance, input } from "./helpers.js";
it("counts completion at vote boundary but rejects newly applied commands there", () => {
  let s = advance(campaign(), 1019);
  s = command(s, {
    type: "startAction",
    slot: "candidate",
    action: { kind: "fundraise" },
  });
  s = advance(s, 59);
  const r = step(s, [input(s, { type: "surrender" })]);
  expect(r.state.result?.reason).toBe("vote");
  expect(r.results[0]?.status).toBe("rejected");
  expect(r.state.candidates[0]!.funds).toBe(6000 + 1080 * 4 + 720);
  const frozen = structuredClone(r.state);
  expect(step(r.state, []).state).toEqual(frozen);
});
it("voting has priority over a simultaneous disconnection deadline", () => {
  let s = advance(campaign(), 1079);
  s.candidates[0]!.disconnectedAt = 990;
  s = advance(s, 1);
  expect(s.result?.reason).toBe("vote");
});
it("one expired disconnect loses, but both disconnected void the match", () => {
  let s = campaign();
  s.candidates[0]!.disconnectedAt = 0;
  s = advance(s, 90);
  expect(s.result?.winners).toEqual(["b"]);
  expect(s.result?.reason).toBe("disconnect");
  s = campaign();
  for (const c of s.candidates) c.disconnectedAt = 0;
  s = advance(s, 90);
  expect(s.result?.reason).toBe("invalid");
});
it("preparation times out to defaults for unready candidates and simultaneously reveals policies", () => {
  let s = createMatch(config, ["a", "b"], 1);
  s.candidates[0]!.policies.development = "development.large";
  s.candidates[1]!.policies.development = "development.preserve";
  s.candidates[1]!.ready = true;
  s = advance(s, 119);
  expect(s.phase).toBe("preparation");
  s = advance(s, 1);
  expect(s.phase).toBe("campaign");
  expect(s.elapsed).toBe(0);
  expect(s.candidates[0]!.policies).toEqual(config.defaultPolicies);
  expect(s.candidates[1]!.policies.development).toBe("development.preserve");
});
