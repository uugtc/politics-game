// 計算方法資料の再現用サンプル。プロジェクトルートで実行:
// node --import tsx docs/verification/balance-calculation-example.mjs
// 対戦処理は本体の createMatch / step を使用する。画面・サーバーは不要。
import { config } from '../../packages/content/src/index.ts';
import { createMatch, step, aggregateDistricts } from '../../packages/game-core/src/index.ts';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const activity = (slot, kind, districtId = 'station-oldtown', issue = 'development') => ({ type: 'startAction', slot, action: { kind, districtId, issue, ...(kind === 'speech' ? { repeat: true } : {}) } });
function simulate(name, commands, startAt = 1, swap = false) {
  let s = createMatch(config, swap ? ['b', 'a'] : ['a', 'b'], 7), serial = 0;
  const input = (id, command, at) => ({ candidateId: id, commandId: `c${++serial}`, applyAt: at, command });
  const prep = step(s, ['a', 'b'].map(id => input(id, { type: 'ready' }, 1)));
  assert(prep.results.every(r => r.status === 'applied'));
  s = prep.state;
  const rejected = []; const trace = [];
  for (let t = 1; t <= config.balance.campaignSeconds; t++) {
    const r = step(s, t === startAt ? commands.map(cmd => input('a', cmd, t)) : []);
    rejected.push(...r.results.filter(r => r.status === 'rejected'));
    s = r.state;
    if (t % 30 === 0) trace.push({ t, districts: aggregateDistricts(s) });
  }
  assert.equal(s.result?.reason, 'vote');
  assert.equal(rejected.length, 0, `${name}: 指示が拒否されました`);
  return { name, startAt, commands, votes: s.result.votes, margin: s.result.votes.a - s.result.votes.b, districts: aggregateDistricts(s), funds: s.candidates.find(c => c.id === 'a').funds / 60, rejected, stoppedEvents: s.events.filter(e => ['funds', 'stopped'].includes(e.kind)), trace };
}
const cases = [
 ['idle', []],
 ['speech', [activity('candidate', 'speech')]],
 ['staff1', [activity('staff1', 'outreach')]],
 ['staff2_same', [activity('staff1', 'outreach'), activity('staff2', 'outreach')]],
 ['staff2_split', [activity('staff1', 'outreach'), activity('staff2', 'outreach', 'factory-riverside')]],
 ['advertise', [activity('advertising', 'advertise')]],
 ['all_same', [activity('candidate', 'speech'), activity('staff1', 'outreach'), activity('staff2', 'outreach'), activity('advertising', 'advertise')]],
 ['late_speech', [activity('candidate', 'speech')], 960],
];
const records = cases.map(([name, commands, start]) => simulate(name, commands, start));
const rerun = simulate('speech', cases[1][1]);
const swapped = simulate('speech', cases[1][1], 1, true);
const policySets = [];
for (const d of config.policies.filter(p => p.issue === 'development'))
 for (const t of config.policies.filter(p => p.issue === 'transit'))
  for (const v of config.policies.filter(p => p.issue === 'service'))
   if (d.cost + t.cost + v.cost <= config.budget) policySets.push([d.id, t.id, v.id]);
const summary = { generatedAt: new Date().toISOString(), configSnapshot: config, conditions: { scenario: config.scenarioId, seed: 7, policies: config.defaultPolicies, opponent: 'idle', district: 'station-oldtown', issue: 'development' }, validPolicyCount: policySets.length, identicalRerun: JSON.stringify(rerun) === JSON.stringify(records[1]), swappedSameVotes: JSON.stringify(swapped.votes) === JSON.stringify(records[1].votes), records };
assert(summary.identicalRerun, '同じ入力で結果が一致しません');
assert(summary.swappedSameVotes, '候補者の列挙順で得票が変わりました');
writeFileSync(new URL('./balance-calculation-samples.json', import.meta.url), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ conditions: summary.conditions, identicalRerun: summary.identicalRerun, swappedSameVotes: summary.swappedSameVotes, records: records.map(({ trace, districts, commands, ...r }) => ({ ...r, station: districts['station-oldtown'] })) }, null, 2));
