import type { MatchState, Candidate } from "./types.js";
import { record } from "./events.js";
export function publishEvidence(
  s: MatchState,
  c: Candidate,
  id: string,
): string | null {
  const e = c.evidence.find((e) => e.id === id);
  if (!e || e.published) return "invalid_evidence";
  const target = s.candidates.find((c) => c.id === e.targetId);
  if (
    !target?.contract ||
    !e.receiptIds.some((id) => target.receipts.some((r) => r.id === id))
  )
    return "invalid_evidence";
  if (target.contract.exposed) return "already_exposed";
  e.published = true;
  target.contract.exposed = true;
  target.contract.stopped = true;
  target.credibility = Math.max(
    0,
    target.credibility - s.config.balance.exposurePenalty,
  );
  record(
    s,
    "exposure",
    "選挙管理機関が秘密資金援助を確認しました。信用が低下し、後続の支給は停止します。",
    target.id,
  );
  return null;
}
