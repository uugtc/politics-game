import { describe, expect, it } from "vitest";
import { resolveGameMode } from "../src/screens/ModeSelection";

describe("mode selection routing", () => {
  it("opens the selector at the root", () => {
    expect(resolveGameMode("", false)).toBe("selection");
  });
  it("lets players open the mayor lobby or an invitation directly", () => {
    expect(resolveGameMode("?mode=mayor", false)).toBe("mayor");
    expect(resolveGameMode("?match=room&invite=code", false)).toBe("mayor");
  });
  it("blocks governance in the public build, even with an invitation", () => {
    expect(resolveGameMode("?mode=governance", false)).toBe("selection");
    expect(resolveGameMode("?mode=governance&match=room", false)).toBe("selection");
  });
  it("preserves the governance route when enabled in development", () => {
    expect(resolveGameMode("?mode=governance&match=room", true)).toBe("governance");
  });
});
