import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import assert from "node:assert/strict";
const directory = process.argv[2];
if (!directory) throw Error("Pass a saved output directory");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (name) => JSON.parse(readFileSync(join(directory, name), "utf8"));
const m = read("manifest.json"), r = read("results.json"), summary = read("summary.json");
assert.equal(sha(readFileSync(join(directory, "results.json"))), m.resultsHash);
assert.equal(sha(readFileSync(join(directory, "summary.json"))), m.summaryHash);
for (const [file, digest] of Object.entries(m.sourceHashes)) {
  assert.equal(sha(readFileSync(join(directory, "source", file))), digest, `Archived source differs: ${file}`);
  if (!process.argv.includes("--saved-only")) assert.equal(sha(readFileSync(file)), digest, `Current source differs: ${file}`);
}
assert.equal(r.fullGames.length, 96); assert.equal(r.policies.length, 96); assert.equal(r.campaign.length, 6); assert.equal(r.edgeCases.length, 7);
for (const scenario of ["npc-events", "npc-no-events", "passive-party-1", "opposition-party-1"]) {
  const games = r.fullGames.filter((g) => g.scenario === scenario); assert.equal(games.length, 24);
  assert.equal(new Set(games.map((g) => g.ideologyOrder.join(","))).size, 24);
}
for (const g of r.fullGames) {
  assert.equal(g.phase, "finished"); assert.equal(g.elapsed, 2400); assert.equal(g.elections.length, 2);
  for (const e of g.elections) assert.equal(Object.values(e.seats).reduce((a, b) => a + b, 0), 40);
  assert(g.parties.every((p) => p.scores.length === 2 && p.scores.every(Number.isFinite)));
}
assert.equal(summary.fullGames, r.fullGames.length); assert.equal(summary.policyComparisons, r.policies.length);
console.log(`Verified ${r.fullGames.length} complete games, ${r.policies.length + r.campaign.length} comparisons, ${r.edgeCases.length} regression groups; ${process.argv.includes("--saved-only") ? "archived" : "current and archived"} source hashes match.`);
