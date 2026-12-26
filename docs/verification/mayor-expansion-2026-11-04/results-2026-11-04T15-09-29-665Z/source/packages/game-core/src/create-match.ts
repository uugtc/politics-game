import type { GameConfig } from "@politics/content";
import type { MatchState, Candidate, Slot, SlotId } from "./types.js";
import { initializeMayor } from "./mayor/state.js";
import {
  targetSupport,
  aggregateDistricts,
  issues,
  snapshotOutlook,
} from "./support.js";
export const slotIds: SlotId[] = [
  "candidate",
  "staff1",
  "staff2",
  "advertising",
];
export function createMatch(
  config: GameConfig,
  ids: string[],
  seed: number,
): MatchState {
  if (
    ids.length < 2 ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !id || id === "__proto__" || id === "constructor")
  )
    throw new Error("Invalid candidate list");
  const candidates: Candidate[] = ids.map((id, i) => ({
    id,
    name: `候補${i + 1}`,
    policies: { ...config.defaultPolicies },
    focus: "development",
    ready: false,
    funds: config.balance.initialFunds * 60,
    credibility: config.balance.initialCredibility,
    fundraiseFatigue: 0,
    fundraiseRecoverProgress: 0,
    slots: Object.fromEntries(
      slotIds.map((id) => [
        id,
        { revision: 0, location: null, action: null, queued: null },
      ]),
    ) as Record<SlotId, Slot>,
    policyChange: null,
    contract: null,
    receipts: [],
    evidence: [],
    polls: [],
    investigations: [],
    disconnectedAt: null,
    notifications: [],
  }));
  const state: MatchState = {
    config,
    seed,
    phase: "preparation",
    elapsed: 0,
    preparationElapsed: 0,
    candidates,
    voters: [],
    events: [],
    result: null,
    outlook: { at: 0, districts: {} },
    newsId: null,
    newsProgress: 0,
    sequence: 0,
  };
  for (const d of config.districts)
    for (const g of d.groups)
      for (const t of g.types) {
        state.voters.push({
          typeId: t.id,
          districtId: d.id,
          population: config.electorate * d.populationShare * g.share * t.share,
          weights: { ...t.weights },
          ratings: { ...t.ratings },
          awareness: Object.fromEntries(
            ids.map((id) => [id, config.balance.initialAwareness]),
          ),
          understanding: Object.fromEntries(
            ids.map((id) => [
              id,
              Object.fromEntries(
                issues.map((issue) => [
                  issue,
                  config.balance.initialUnderstanding,
                ]),
              ),
            ]),
          ) as Record<string, Record<(typeof issues)[number], number>>,
          support: {},
          abstention: 0,
        });
      }
  for (const v of state.voters) Object.assign(v, targetSupport(state, v));
  state.outlook = snapshotOutlook(state);
  if (config.mayor) initializeMayor(state);
  return state;
}
