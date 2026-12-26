import type { MatchState, InternalEvent } from "./types.js";
export function record(
  state: MatchState,
  kind: string,
  message: string,
  candidateId?: string,
  visibility: "public" | "private" = "public",
  details?: import("@politics/protocol").EventDetails & Record<string, unknown>,
) {
  const event: InternalEvent = {
    at: state.elapsed,
    kind,
    message,
    visibility,
    ...(candidateId ? { candidateId } : {}),
    ...(details ? { details } : {}),
  };
  state.events.push(event);
  if (visibility === "private" && candidateId) {
    const c = state.candidates.find((c) => c.id === candidateId);
    c?.notifications.push({ at: event.at, kind, message, candidateId,
      ...(details?.slotId ? { details: { slotId: details.slotId } } : {}),
    });
  }
}
