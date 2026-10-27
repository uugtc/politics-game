import { config } from "@politics/content";
import {
  createMatch,
  step,
  type MatchState,
  type AppliedInput,
} from "@politics/game-core";
import type { GameCommand } from "@politics/protocol";
import { mkdir, writeFile } from "node:fs/promises";
const districts = config.districts.map((d) => d.id);
let sequence = 0;
function run(assisted: string | null, discloseAt: number | null, swap = false) {
  let s = createMatch(config, swap ? ["b", "a"] : ["a", "b"], 7);
  const input = (candidateId: string, command: GameCommand): AppliedInput => ({
    candidateId,
    commandId: `script-${++sequence}`,
    applyAt: (s.phase === "preparation" ? s.preparationElapsed : s.elapsed) + 1,
    command,
  });
  s = step(
    s,
    ["a", "b"].flatMap((id) => [
      input(id, {
        type: "selectPolicies",
        focus: "development",
        policies: {
          development: "development.large",
          transit: "transit.maintain",
          service: "service.maintain",
        },
      }),
      input(id, { type: "ready" }),
    ]),
  ).state;
  for (let second = 1; second <= 1080; second++) {
    const inputs: AppliedInput[] = [];
    for (const c of s.candidates) {
      if (second === 1) {
        inputs.push(
          input(c.id, {
            type: "startAction",
            slot: "candidate",
            action: {
              kind: "speech",
              districtId: districts[0]!,
              issue: "development",
              repeat: true,
            },
          }),
        );
        inputs.push(
          input(c.id, {
            type: "startAction",
            slot: "staff1",
            action: {
              kind: "outreach",
              districtId: districts[1]!,
              issue: "development",
            },
          }),
        );
        inputs.push(
          input(c.id, {
            type: "startAction",
            slot: "staff2",
            action: {
              kind: "outreach",
              districtId: districts[2]!,
              issue: "transit",
            },
          }),
        );
        inputs.push(
          input(c.id, {
            type: "startAction",
            slot: "advertising",
            action: {
              kind: "advertise",
              districtId: districts[0]!,
              issue: "development",
            },
          }),
        );
      }
      if (c.id === assisted && second === 120)
        inputs.push(
          input(c.id, {
            type: "acceptFunding",
            organizationId: config.organizations[0]!.id,
          }),
        );
      if (assisted && c.id !== assisted && second === discloseAt! - 92)
        inputs.push(
          input(c.id, {
            type: "startAction",
            slot: "staff2",
            action: { kind: "investigate", targetId: assisted },
          }),
        );
      if (
        c.id !== assisted &&
        discloseAt !== null &&
        second === discloseAt &&
        c.evidence.length
      )
        inputs.push(
          input(c.id, { type: "publish", evidenceId: c.evidence[0]!.id }),
        );
      // A deterministic, visible rule: raise money if low, then resume speaking.
      const a = c.slots.candidate.action;
      if (second > 1 && c.funds < 12 * 60 && a?.kind !== "fundraise")
        inputs.push(
          input(c.id, {
            type: "startAction",
            slot: "candidate",
            action: { kind: "fundraise" },
          }),
        );
      if (second > 1 && !a && c.funds >= 12 * 60)
        inputs.push(
          input(c.id, {
            type: "startAction",
            slot: "candidate",
            action: {
              kind: "speech",
              districtId: districts[0]!,
              issue: "development",
              repeat: true,
            },
          }),
        );
    }
    s = step(s, inputs).state;
  }
  return {
    assisted,
    discloseAt,
    swapped: swap,
    result: s.result,
    candidates: s.candidates.map((c) => ({
      id: c.id,
      funds: c.funds / 60,
      credibility: c.credibility,
      payments: c.receipts.length,
      exposed: c.contract?.exposed ?? false,
      actionStarts: s.events.filter(
        (e) => e.candidateId === c.id && e.kind === "action",
      ).length,
    })),
  };
}
async function main() {
  const records = [
    run(null, null),
    run("a", null),
    run("a", 300),
    run("a", 1020),
    run("b", 300, true),
    run("b", 1020, true),
  ];
  await mkdir("docs/verification", { recursive: true });
  await writeFile(
    "docs/verification/playtest-comparison.json",
    JSON.stringify(
      {
        kind: "deterministic scripted simulation, not human playtest",
        campaignSeconds: 1080,
        records,
      },
      null,
      2,
    ),
  );
  console.log(
    records.map((r) => ({
      aid: r.assisted,
      publish: r.discloseAt,
      swapped: r.swapped,
      votes: r.result?.votes,
      credit: r.candidates.map((c) => c.credibility),
    })),
  );
}
void main();
