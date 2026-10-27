import { it, expect } from "vitest";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository } from "../src/repository.js";
import { config } from "@politics/content";
it("maintenance invalidates pending preparation without a loser and lets existing campaigns drain", async () => {
  const r = new Runtime(new MemoryRepository(), [config]);
  await r.initialize();
  const session = (id: string) => ({
    id,
    tokenHash: id,
    expiresAt: Date.now() + 1e6,
  });
  const data = {
    name: "だれでも歓迎",
    scenarioId: config.scenarioId,
    visibility: "public" as const,
  };
  const waiting = await r.createRoom(session("waiting"), data);
  const campaign = await r.createRoom(session("a"), data);
  await r.joinRoom(session("b"), campaign.id);
  for (const c of campaign.state.candidates) c.ready = true;
  r.tick();
  r.setMaintenance(true);
  expect(waiting.state.result?.reason).toBe("invalid");
  expect(waiting.state.result?.winners).toEqual([]);
  expect(r.accepting).toBe(false);
  r.tick();
  expect(campaign.state.elapsed).toBe(1);
  expect(campaign.state.phase).toBe("campaign");
  r.setMaintenance(false);
  expect(r.accepting).toBe(true);
});
