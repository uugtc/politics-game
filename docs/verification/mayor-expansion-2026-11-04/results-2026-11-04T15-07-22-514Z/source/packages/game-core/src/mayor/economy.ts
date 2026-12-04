import type { MatchState } from "../types.js";
import { cfg, mayor, people, credit } from "./state.js";
export function collectMayorDonations(s: MatchState) {
  const config = cfg(s), state = mayor(s);
  const candidates = [...state.candidates].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < state.voters.length; i++) {
    const v = state.voters[i]!, proto = config.residents[i]!;
    if (v.donationRemaining <= 0) continue;
    const claims = candidates.map(c => {
      const workers = c.tasks.filter(t => t.kind === "fundraise" && t.districtId === v.districtId && t.readyAt <= s.elapsed).reduce((n, t) => n + people(t), 0);
      const candidate = c.action?.kind === "fundraise" && c.action.districtId === v.districtId && c.action.readyAt <= s.elapsed ? .6 : 0;
      const reach = 1.8 * workers / (workers + 100) + candidate;
      return v.population * proto.donationCapacity * v.support[c.id]! * proto.donationWillingness * (.25 + .75 * v.awareness[c.id]!) * (.2 + .8 * c.credibility / 60) * (1 - Math.exp(-reach)) * config.donationContact;
    });
    const wanted = claims.reduce((a, b) => a + b, 0), ratio = wanted > 0 ? Math.min(1, v.donationRemaining / wanted) : 0;
    candidates.forEach((c, j) => { const actual = claims[j]! * ratio; credit(c, actual); c.donations += actual; });
    v.donationRemaining = Math.max(0, v.donationRemaining - Math.min(v.donationRemaining, wanted));
  }
}
