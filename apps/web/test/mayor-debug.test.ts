import { commandSchema } from "@politics/protocol";
import { expect, it } from "vitest";
import { advance, enqueue, startDebug } from "../src/mayor/debugMatch";
import { buildMayorView } from "../../server/src/mayor-view";

it("keeps paused commands pending until the next tick, then advances exactly once", () => {
  const start = startDebug();
  expect(start.paused).toBe(true);
  expect(start.message).toBe("");
  expect(start.state.elapsed).toBe(45);
  expect(buildMayorView(start.state, "candidate1").self.polls).toHaveLength(1);
  const draft = enqueue(start, { type: "mayorStop", id: "outreach" });
  expect(draft.state).toBe(start.state);
  expect(buildMayorView(draft.state, "candidate1").self.tasks).toHaveLength(2);
  const applied = advance(draft, 1);
  expect(applied.pending).toHaveLength(0);
  expect(applied.message).toBe("");
  expect(buildMayorView(applied.state, "candidate1").self.tasks).toHaveLength(1);
  const later = advance(applied, 15);
  expect(later.paused).toBe(true);
  expect(later.state.elapsed).toBe(61);
  expect(later.state).toEqual(advance(draft, 16).state);
});

it("can enter preparation and start a separate local election from a paused step", () => {
  const prep = startDebug(true);
  expect(prep.state.phase).toBe("preparation");
  const next = advance(enqueue(prep, { type: "ready" }), 1);
  expect(next.state.phase).toBe("campaign");
  expect(next.state.elapsed).toBe(0);
  expect(next.paused).toBe(true);
});

it("shares the submitted candidate name with both views only for this election", () => {
  const initial = startDebug(true);
  const submitted = commandSchema.parse({ type: "mayorPledges", pledges: [], name: " 川瀬 未来 " });
  const game = advance(enqueue(enqueue(initial, submitted), { type: "ready" }), 1);
  expect(game.message).toBe("");
  expect(game.state.phase).toBe("campaign");
  for (const viewer of ["candidate1", "candidate2"]) {
    const candidates = buildMayorView(game.state, viewer).candidates;
    expect(candidates.map((c) => c.name)).toEqual(["川瀬 未来", "候補2"]);
  }
  const attempt = advance(enqueue(game, { type: "mayorPledges", pledges: [], name: "改名" }), 1);
  expect(attempt.message).toContain("already_started");
  expect(buildMayorView(attempt.state, "candidate2").candidates[0]!.name).toBe("川瀬 未来");
  expect(buildMayorView(startDebug(true).state, "candidate1").candidates[0]!.name).toBe("候補1");
});

it("accepts legacy unnamed pledges and rejects unsafe or oversized display names", () => {
  const cmd = { type: "mayorPledges", pledges: [] };
  expect(commandSchema.safeParse(cmd).success).toBe(true);
  for (const name of ["   ", "123456789", "川\n瀬", "<html>", "a\u202eb"])
    expect(commandSchema.safeParse({ ...cmd, name }).success).toBe(false);
});
