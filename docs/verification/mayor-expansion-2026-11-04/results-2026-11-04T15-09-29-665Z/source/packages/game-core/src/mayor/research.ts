import { mayorIssues, mayorPolicyRating } from "@politics/content";
import type { MayorCandidateState } from "@politics/protocol";
import type { MatchState } from "../types.js";
import { cfg, mayor, notice, people } from "./state.js";
import { researchKey } from "./workforce.js";
import { mayorNewsBoosts } from "./news.js";
export function advanceMayorResearch(s: MatchState, c: MayorCandidateState) {
  for (const r of [...c.research]) {
    if (r.kind === "bribe") continue;
    const assigned = c.tasks.filter(t => researchKey(t) === r.key && t.readyAt <= s.elapsed);
    const n = assigned.reduce((n, t) => n + people(t), 0); if (!n) continue;
    r.progress += n / 10; r.workingSeconds++;
    const required = r.kind === "poll" ? 45 : 90, minimum = r.kind === "poll" ? 15 : 30;
    if (r.progress + 1e-8 < required || r.workingSeconds < minimum) continue;
    if (r.kind === "poll") {
      const residents = cfg(s).residents.filter(v => v.districtId === r.districtId);
      const population = residents.reduce((n, v) => n + v.population, 0);
      const boosts = mayorNewsBoosts(s), weightTotal = 1 + Object.values(boosts).reduce((n, v) => n + v, 0);
      c.polls.push({ districtId: r.districtId!, at: s.elapsed,
        weights: Object.fromEntries(mayorIssues.map(issue => [issue, residents.reduce((n, v) => n + v.population * (v.weights[issue] + boosts[issue]) / weightTotal, 0) / population])) as typeof residents[number]["weights"],
        policies: cfg(s).policies.map(p => {
          const distribution = [0, 0, 0, 0, 0]; let approval = 0;
          for (const v of residents) {
            const value = mayorPolicyRating(cfg(s), v, [p.id], p.issue) - v.baseline[p.issue];
            approval += v.population * value / population;
            distribution[value <= -.5 ? 0 : value < -.05 ? 1 : value <= .05 ? 2 : value < .5 ? 3 : 4]! += v.population / population;
          }
          return { id: p.id, approval, distribution };
        }) });
      notice(s, c, `${s.config.districts.find(d => d.id === r.districtId)!.label}の公約調査が完了しました。`);
    } else {
      // Commands at this second have not run yet. Keep that boundary for the next investigation.
      const through = s.elapsed - 1;
      const found = mayor(s).cases.filter(crime => crime.ownerId !== c.id && crime.at >= r.from && crime.at <= through && (r.kind === "financeInvestigate" ? crime.kind === "funding" : crime.kind !== "funding" && crime.districtId === r.districtId));
      for (const crime of found) if (!crime.exposed && !c.evidence.some(e => e.caseId === crime.id)) c.evidence.push({ id: `evidence-${++s.sequence}`, caseId: crime.id, targetId: crime.ownerId, kind: crime.kind, organizationId: crime.organizationId, districtId: crime.districtId, principal: crime.principal, from: r.from, through, foundAt: s.elapsed, published: false });
      notice(s, c, `${r.kind === "financeInvestigate" ? "資金" : "地域活動"}調査：${r.from}〜${through}秒の${found.length ? `事件${found.length}件を確認` : "不正は確認されず"}。以後の行為は未調査です。`);
    }
    const through = r.kind === "poll" ? s.elapsed : s.elapsed - 1;
    const prior = c.surveyed.find(p => p.key === r.key); if (prior) prior.through = through; else c.surveyed.push({ key: r.key, through });
    c.tasks = c.tasks.filter(t => researchKey(t) !== r.key); c.research = c.research.filter(x => x !== r);
  }
  for (const task of [...c.tasks]) if (task.kind === "bribe" && task.readyAt <= s.elapsed) {
    // Bribery work has a 60-second / 10-worker baseline, with a 30-second minimum.
    const key = `bribe:${task.caseId}`;
    let r = c.research.find(r => r.key === key);
    if (!r) { r = { key, kind: "bribe", districtId: task.districtId, progress: 0, workingSeconds: 0, from: s.elapsed }; c.research.push(r); }
    if (people(task) < 10) continue;
    r.progress += people(task) / 10; r.workingSeconds++;
    if (r.progress >= 60 && r.workingSeconds >= 30) {
      const crime = mayor(s).cases.find(crime => crime.id === task.caseId)!;
      if (!crime.exposed && !c.blockedOrganizations.includes(task.organizationId!)) crime.active = true;
      c.tasks = c.tasks.filter(t => t !== task); c.research = c.research.filter(x => x !== r);
      notice(s, c, "買収の実行が完了しました。支持への圧力が生じていますが、投票先は確約されません。");
    }
  }
}
