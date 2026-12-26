import type { MatchState, Candidate } from "./types.js";
import { record } from "./events.js";
function conditionsMet(s: MatchState, c: Candidate) {
  const org = s.config.organizations.find(
    (o) => o.id === c.contract?.organizationId,
  );
  return !!org && Object.values(c.policies).includes(org.policyId);
}
function pay(s: MatchState, c: Candidate) {
  const b = s.config.balance;
  c.receipts.push({
    id: `receipt-${c.id}-${c.receipts.length + 1}`,
    at: s.elapsed,
    amount: b.fundingAmount,
  });
  c.funds += b.fundingAmount * 60;
  c.contract!.payments++;
  record(s, "funding", "秘密援助を受領しました。", c.id, "private");
}
export function acceptFunding(
  s: MatchState,
  c: Candidate,
  id: string,
): string | null {
  const b = s.config.balance,
    org = s.config.organizations.find((o) => o.id === id);
  if (s.elapsed < b.fundingOpen || s.elapsed > b.fundingClose)
    return "funding_closed";
  if (c.contract) return "already_contracted";
  if (!org || !Object.values(c.policies).includes(org.policyId))
    return "funding_condition";
  c.contract = {
    organizationId: id,
    acceptedAt: s.elapsed,
    payments: 0,
    stopped: false,
    exposed: false,
  };
  pay(s, c);
  return null;
}
export function processFunding(s: MatchState) {
  const b = s.config.balance;
  for (const c of s.candidates) {
    const contract = c.contract;
    if (!contract) continue;
    if (!conditionsMet(s, c) || contract.exposed) contract.stopped = true;
    if (
      !contract.stopped &&
      contract.payments < b.fundingPayments &&
      s.elapsed >= contract.acceptedAt + contract.payments * b.fundingInterval
    )
      pay(s, c);
  }
}
