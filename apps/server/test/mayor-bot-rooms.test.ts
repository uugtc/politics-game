import { afterEach, expect, it, vi } from "vitest";
import { mayorScenarios } from "@politics/content";
import { Runtime } from "../src/runtime.js";
import { MemoryRepository, type SeatRecord } from "../src/repository.js";

class DelayedSeatRepository extends MemoryRepository {
  hold: Promise<void> | null = null;
  async addSeat(id: string, seat: SeatRecord) {
    if (this.hold) await this.hold;
    return super.addSeat(id, seat);
  }
}

const host = { id: "host", tokenHash: "h", expiresAt: Date.now() + 1e6 };
const guest = { id: "guest", tokenHash: "g", expiresAt: Date.now() + 1e6 };

async function openPublic() {
  const runtime = new Runtime(new MemoryRepository(), mayorScenarios);
  await runtime.initialize();
  const room = await runtime.createRoom(host, {
    scenarioId: mayorScenarios[0]!.scenarioId,
    name: "だれでも歓迎",
    visibility: "public",
  });
  runtime.connect(room.id, host.id);
  return { runtime, room };
}

afterEach(() => vi.useRealTimers());

it("does not add a bot before the 60s deadline", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(59_000);
  runtime.tick();
  await runtime.drainFills();
  expect(room.seats).toHaveLength(1);
  expect(runtime.view(room, "candidate1").phase).toBe("waiting");
});

it("adds a bot after 60s when the host is connected", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  expect(room.seats).toEqual([
    { candidateId: "candidate1", sessionId: "host", bot: false },
    { candidateId: "candidate2", sessionId: null, bot: true },
  ]);
  expect(runtime.view(room, "candidate1").phase).toBe("preparation");
});

it("does not add a bot to a private invitation room", async () => {
  vi.useFakeTimers();
  const runtime = new Runtime(new MemoryRepository(), mayorScenarios);
  await runtime.initialize();
  const room = await runtime.createRoom(host, {
    scenarioId: mayorScenarios[0]!.scenarioId,
    name: "だれでも歓迎",
    visibility: "private",
  });
  runtime.connect(room.id, host.id);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  expect(room.seats).toHaveLength(1);
});

it("does not add a bot while the host is disconnected, then fills after reconnect", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  const connection = [...room.epochs.keys()][0]!;
  runtime.disconnect(room.id, "candidate1", room.epochs.get("candidate1")!);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  expect(room.seats).toHaveLength(1);
  runtime.connect(room.id, host.id);
  runtime.tick();
  await runtime.drainFills();
  expect(room.seats.some((s) => s.bot)).toBe(true);
  expect(connection).toBe("candidate1");
});

it("keeps a human joiner and does not add a bot", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  await runtime.joinRoom(guest, room.id);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  expect(room.seats.map((s) => s.bot)).toEqual([false, false]);
});

it("never seats more than two candidates when join and fill race", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  const fill = runtime.drainFills();
  const join = runtime.joinRoom(guest, room.id).catch((error: Error) => error);
  await Promise.all([fill, join]);
  expect(room.seats).toHaveLength(2);
  expect(new Set(room.seats.map((s) => s.candidateId)).size).toBe(2);
});

it("does not fill if the host disconnects after tick before drain", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  runtime.disconnect(room.id, "candidate1", room.epochs.get("candidate1")!);
  await runtime.drainFills();
  expect(room.seats).toHaveLength(1);
  expect(room.seats.some((s) => s.bot)).toBe(false);
});

it("does not fill if the host closes the waiting room after tick before drain", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  runtime.leaveWaitingRoom(room.id, host.id);
  await runtime.drainFills();
  expect(room.seats).toHaveLength(1);
  expect(room.seats.some((s) => s.bot)).toBe(false);
  expect(room.state.phase).toBe("finished");
});

it("does not close a waiting room or seat a bot onto a finished match during an in-flight fill", async () => {
  vi.useFakeTimers();
  const repository = new DelayedSeatRepository();
  const runtime = new Runtime(repository, mayorScenarios);
  await runtime.initialize();
  const room = await runtime.createRoom(host, {
    scenarioId: mayorScenarios[0]!.scenarioId,
    name: "だれでも歓迎",
    visibility: "public",
  });
  runtime.connect(room.id, host.id);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  let release!: () => void;
  repository.hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fill = runtime.drainFills();
  await Promise.resolve();
  expect(() => runtime.leaveWaitingRoom(room.id, host.id)).toThrow(
    "ROOM_UNAVAILABLE",
  );
  expect(room.state.phase).not.toBe("finished");
  release();
  await fill;
  expect(room.seats).toHaveLength(2);
  expect(room.seats[1]).toEqual({
    candidateId: "candidate2",
    sessionId: null,
    bot: true,
  });
});

it("keeps memory and repository seats aligned if the host disconnects during addSeat", async () => {
  vi.useFakeTimers();
  const repository = new DelayedSeatRepository();
  const runtime = new Runtime(repository, mayorScenarios);
  await runtime.initialize();
  const room = await runtime.createRoom(host, {
    scenarioId: mayorScenarios[0]!.scenarioId,
    name: "だれでも歓迎",
    visibility: "public",
  });
  runtime.connect(room.id, host.id);
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  let release!: () => void;
  repository.hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fill = runtime.drainFills();
  await Promise.resolve();
  runtime.disconnect(room.id, "candidate1", room.epochs.get("candidate1")!);
  release();
  await fill;
  const stored = repository.matches.get(room.id);
  expect(stored?.seats).toEqual(room.seats);
  expect(room.seats).toHaveLength(stored?.seats.length ?? -1);
});

it("exposes recruit remaining time only for public waiting rooms", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(15_000);
  const view = runtime.view(room, "candidate1");
  expect(view.recruitRemaining).toBe(45);
  expect(view.candidates.every((c) => c.bot === false)).toBe(true);
});

it("applies default bot preparation commands on the first match tick after fill", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  runtime.tick();
  expect(room.state.candidates.find((c) => c.id === "candidate2")?.ready).toBe(true);
  expect(
    room.inputs.some(
      (i) => i.candidateId === "candidate2" && i.command.type === "ready",
    ),
  ).toBe(true);
  expect(runtime.view(room, "candidate1").candidates.find((c) => c.id === "candidate2")?.bot).toBe(true);
});

it("omits recruit remaining time for invitation waiting rooms", async () => {
  vi.useFakeTimers();
  const runtime = new Runtime(new MemoryRepository(), mayorScenarios);
  await runtime.initialize();
  const room = await runtime.createRoom(host, {
    scenarioId: mayorScenarios[0]!.scenarioId,
    name: "だれでも歓迎",
    visibility: "private",
  });
  runtime.connect(room.id, host.id);
  vi.advanceTimersByTime(15_000);
  const view = runtime.view(room, "candidate1");
  expect(view.recruitRemaining).toBeUndefined();
  expect(view.candidates.every((c) => c.bot === false)).toBe(true);
});

it("keeps public recruit remaining as a non-negative integer of seconds", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  expect(runtime.view(room, "candidate1").recruitRemaining).toBe(60);
  vi.advanceTimersByTime(60_500);
  expect(runtime.view(room, "candidate1").recruitRemaining).toBe(0);
});

it("applies bot commands with bot ids from the bot seat view", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  runtime.tick();
  const botInputs = room.inputs.filter((i) => i.candidateId === "candidate2");
  expect(botInputs.length).toBeGreaterThan(0);
  expect(botInputs.every((i) => i.commandId.startsWith("bot-"))).toBe(true);
  expect(botInputs.every((i) => i.applyAt === 1)).toBe(true);
  expect(botInputs.map((i) => i.command.type)).toEqual([
    "mayorPledges",
    "ready",
  ]);
  expect(room.queue.filter((i) => i.candidateId === "candidate2")).toEqual([]);
});

it("does not enqueue bot commands after a match has finished", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  runtime.tick();
  room.state.candidates.find((c) => c.id === "candidate1")!.ready = true;
  runtime.tick();
  expect(room.state.phase).toBe("campaign");
  room.state.elapsed = mayorScenarios[0]!.mayor!.campaignSeconds;
  runtime.tick();
  expect(room.state.phase).toBe("finished");
  expect(room.queue.filter((i) => i.candidateId === "candidate2")).toEqual([]);
  const botInputsAfterFinish = room.inputs.filter(
    (i) => i.candidateId === "candidate2",
  ).length;
  runtime.tick();
  expect(room.queue).toEqual([]);
  expect(
    room.inputs.filter((i) => i.candidateId === "candidate2").length,
  ).toBe(botInputsAfterFinish);
});

it("notifies public waiting rooms each tick so the countdown can move", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  let updates = 0;
  runtime.onUpdate = (updated) => {
    if (updated.id === room.id) updates += 1;
  };
  vi.advanceTimersByTime(1_000);
  runtime.tick();
  expect(updates).toBe(1);
  expect(runtime.view(room, "candidate1").recruitRemaining).toBe(59);
});

it("does not disconnect a bot seat", async () => {
  vi.useFakeTimers();
  const { runtime, room } = await openPublic();
  vi.advanceTimersByTime(60_000);
  runtime.tick();
  await runtime.drainFills();
  room.epochs.set("candidate2", 1);
  runtime.disconnect(room.id, "candidate2", 1);
  expect(room.connected.has("candidate2")).toBe(true);
  expect(runtime.view(room, "candidate1").candidates.find((c) => c.id === "candidate2")?.connected).toBe(true);
});
