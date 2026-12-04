export * from "./types.js";
export { balance } from "./balance.js";
export { districts } from "./city.js";
export { policies } from "./policies.js";
export { scenarios } from "./scenarios.js";

import { scenarios } from "./scenarios.js";

export const config = scenarios[0]!;

export function getConfig(scenarioId: string) {
  const found = scenarios.find(
    (scenario) => scenario.scenarioId === scenarioId,
  );
  if (!found) throw new Error(`Unknown scenario: ${scenarioId}`);
  return found;
}
export { cityHeadlines, cityNewsInterval } from "./city-news.js";
export * from "./governance.js";
export * from "./mayor/index.js";
