import { afterEach, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({ handlers: new Map<string, (...args: any[]) => void>(), ack: null as null | ((error: null, receipt: any) => void), result: [] as any[] }));
vi.mock("socket.io-client", () => ({ io: () => ({
  on: (event: string, handler: (...args: any[]) => void) => fake.handlers.set(event, handler),
  connect() {}, disconnect() {},
  timeout: () => ({ emit: (_event: string, _input: unknown, ack: typeof fake.ack) => { fake.ack = ack; } }),
  emit: (_event: string, _input: unknown, ack: (receipts: any[]) => void) => ack(fake.result),
}) }));
import { GovernanceConnection } from "../src/governance/network.js";
afterEach(() => { vi.unstubAllGlobals(); fake.handlers.clear(); fake.result = []; });
it("retains an uncertain write until the recovered authoritative receipt is available", () => {
  const stored = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  const connection = new GovernanceConnection("test");
  const view = { partyId: "party-1", connectionEpoch: 1, bills: [] };
  fake.handlers.get("view")!(view);
  connection.send({ type: "ready" });
  const pending = JSON.parse(stored.get("kawase.governance.pending.test")!)[0];
  fake.ack!(null, { commandId: pending.commandId, status: "unknown", ok: false, code: "UNAVAILABLE" });
  expect(connection.getSnapshot().pending).toBe(1);
  fake.result = [{ commandId: pending.commandId, status: "applied", ok: true, code: "ok" }];
  fake.handlers.get("view")!(view);
  expect(connection.getSnapshot().pending).toBe(0);
  expect(connection.getSnapshot().message).toBe("操作を受け付けました。");
  connection.close();
});
