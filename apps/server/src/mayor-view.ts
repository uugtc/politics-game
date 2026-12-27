import { mayorIssues, type MayorIssue } from "@politics/content";
import type { MatchState } from "@politics/game-core";
import { mayorActiveNews } from "@politics/game-core";
import type { MayorPlayerView } from "@politics/protocol";
export function buildMayorView(s: MatchState, candidateId: string): MayorPlayerView {
  const state = s.mayor!, { residents, ...catalog } = s.config.mayor!;
  const unknownShare = 1 / (state.candidates.length + 1);
  const self = state.candidates.find(c => c.id === candidateId)!;
  const population = (district: string, key: "age" | "income" | "employment" | "housing" | "children") => {
    const result: Record<string, number> = {};
    for (const v of residents) {
      if (v.districtId !== district) continue;
      const value = String(v[key]);
      result[value] = (result[value] ?? 0) + v.population;
    }
    return result;
  };
  const count = (t: typeof self.tasks[number]) => t.normal + t.hires.reduce((n, h) => n + h.people, 0);
  return {
    news: mayorActiveNews(s),
    catalog: structuredClone(catalog), self: structuredClone(self),
    candidates: state.candidates.map(c => ({ id: c.id, name: s.candidates.find(x => x.id === c.id)!.name, pledges: s.phase === "preparation" && c.id !== candidateId ? [] : [...c.pledges], credibility: c.credibility >= 50 ? "安定" : c.credibility >= 25 ? "揺らぎ" : "深刻",
      speech: c.action?.kind === "speech" && c.action.districtId && c.action.readyAt <= s.elapsed ? { districtId: c.action.districtId, issue: c.action.issue } : null,
      advertisements: [...new Map(c.tasks.filter(t => t.kind === "advertise" && t.readyAt <= s.elapsed && count(t) >= 5).map(t => [`${t.districtId}:${t.issue}`, { districtId: t.districtId!, issue: t.issue }])).values()],
    })),
    districts: s.config.districts.map(d => {
      const voters = state.voters.filter(v => v.districtId === d.id);
      const size = voters.reduce((n, v) => n + v.population, 0);
      // Only send district averages for the requesting campaign, in tenths of a percent.
      const average = (read: (v: typeof voters[number]) => number) =>
        Math.round(1000 * voters.reduce((n, v) => n + v.population * read(v), 0) / size) / 1000;
      const selfReach = {
        awareness: average(v => v.awareness[candidateId]!),
        understanding: Object.fromEntries(mayorIssues.map(issue =>
          [issue, average(v => v.understanding[candidateId]![issue])])) as Record<MayorIssue, number>,
      };
      const result = state.outlook.districts.find(x => x.id === d.id);
      return { id: d.id, label: d.label, population: size, selfReach, support: result?.support ?? Object.fromEntries(state.candidates.map(c => [c.id, unknownShare])), abstention: result?.abstention ?? unknownShare,
        composition: { age: population(d.id, "age"), income: population(d.id, "income"), employment: population(d.id, "employment"),
          housing: population(d.id, "housing"), children: population(d.id, "children") },
        activity: Object.fromEntries(state.candidates.map(c => {
          const activity = c.tasks.filter(t => ["outreach", "bribe"].includes(t.kind) && t.districtId === d.id && t.readyAt <= s.elapsed).reduce((n, t) => n + count(t), 0) + c.hires.filter(h => h.districtId === d.id && h.startsAt <= s.elapsed).reduce((n, h) => n + h.people, 0);
          return [c.id, activity < 15 ? "少ない" : activity < 60 ? "通常" : "多い"];
        })),
      };
    }),
    review: s.phase === "finished" ? state.candidates.map(c => ({ id: c.id, funds: c.funds, debt: c.debt, credibility: c.credibility, donations: c.donations, funding: c.funding, spent: c.spent, contracts: structuredClone(c.contracts), cases: state.cases.filter(crime => crime.ownerId === c.id).map(({ id, kind, districtId, organizationId, at, exposed }) => ({ id, kind, districtId, organizationId, at, exposed })) })) : null,
  };
}
