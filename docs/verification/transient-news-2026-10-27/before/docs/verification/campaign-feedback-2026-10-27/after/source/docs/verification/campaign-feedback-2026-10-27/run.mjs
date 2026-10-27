// From the project root: node --import tsx docs/verification/campaign-feedback-2026-10-27/run.mjs
// Finite comparisons, not a search for globally optimal strategies.
import { scenarios } from '../../../packages/content/src/index.ts';
import { run, policySets } from '../balance-evaluation/run.mjs';
import { writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const started = performance.now();
const root = new URL('./after/', import.meta.url);
mkdirSync(root, { recursive: true });
let simulations = 0;
function simulate(...args) { simulations++; return run(...args); }
function summary(r) { return { votes: r.votes, margin: r.margin, candidates: r.candidates, trace: r.trace?.filter(t => [180,600,1080].includes(t.t)) }; }
const activity = [];
for (const config of scenarios) for (const policies of [config.defaultPolicies, { ...config.defaultPolicies, development: 'development.large' }])
for (const credibility of [60,40,0]) for (const kind of ['speech','outreach','advertise']) for (const at of [1,600]) {
  const bot = (s,id,t) => {
    if (t === 1) s.candidates.find(c => c.id === id).credibility = credibility;
    return t === at ? [{ type: 'startAction', slot: {speech:'candidate',outreach:'staff1',advertise:'advertising'}[kind], action: {kind,districtId:config.districts[0].id,issue:'development',...(kind==='speech'?{repeat:true}:{})} }] : [];
  };
  const old = simulate({ ...config, balance: { ...config.balance, lowCredibilityUnderstandingFloor: 1 } }, policies, policies, bot, {idle:true}, {trace:true});
  const current = simulate(config, policies, policies, bot, {idle:true}, {trace:true});
  if (credibility === 60) assert.deepEqual(current, old);
  assert.equal(current.candidates.a.funds, old.candidates.a.funds);
  assert.equal(current.candidates.a.credit, old.candidates.a.credit);
  activity.push({scenario:config.scenarioId,policies,credibility,kind,at,without:summary(old),with:summary(current),marginChange:current.margin-old.margin});
}
console.log(`activity: ${activity.length} paired cases`);
const secrets = [];
for (const config of scenarios) for (const mode of ["no_aid","unexposed","evidence_only",222,480,900,1050,1079]) for (const recover of [false,true]) {
  const policies = { ...config.defaultPolicies, development:'development.large' };
  const oa={issue:'mixed',aid:mode!=="no_aid",recover};
  const ob={issue:'mixed',...((mode==='evidence_only'||typeof mode==='number')?{investigateAt:131}:{}),...(typeof mode==='number'?{publishAt:mode}:{})};
  const old=simulate({...config,balance:{...config.balance,lowCredibilityUnderstandingFloor:1}},policies,policies,oa,ob);
  const current=simulate(config,policies,policies,oa,ob);
  secrets.push({scenario:config.scenarioId,mode,recover,without:summary(old),with:summary(current),marginChange:current.margin-old.margin});
}
console.log(`secret funding: ${secrets.length} paired cases`);
const news=[];
for(const config of scenarios) for(const policies of policySets) {
  const without=simulate({...config,news:[]},policies,config.defaultPolicies,{issue:'mixed'},{issue:'mixed'});
  const current=simulate(config,policies,config.defaultPolicies,{issue:'mixed'},{issue:'mixed'});
  news.push({scenario:config.scenarioId,policies,without:summary(without),with:summary(current),marginChange:current.margin-without.margin});
}
const cosmetic=[];
for(const config of scenarios) {
  const old=simulate({...config,rulesVersion:'1.1.0'},config.defaultPolicies,config.defaultPolicies,{issue:'mixed'},{idle:true});
  const current=simulate(config,config.defaultPolicies,config.defaultPolicies,{issue:'mixed'},{idle:true});
  assert.deepEqual(old,current);
  cosmetic.push({scenario:config.scenarioId,identical:true,margin:current.margin});
}
const range = rows => ({cases:rows.length,min:Math.min(...rows.map(r=>r.marginChange)),max:Math.max(...rows.map(r=>r.marginChange))});
const report={date:'2026-10-27',rulesVersion:'1.2.0',simulations,elapsedSeconds:(performance.now()-started)/1000,activity:range(activity),activityByCredibility:Object.fromEntries([60,40,0].map(c=>[c,range(activity.filter(r=>r.credibility===c))])),secrets:range(secrets),news:range(news),newsByScenario:Object.fromEntries(scenarios.map(c=>[c.scenarioId,range(news.filter(r=>r.scenario===c.scenarioId))])),cosmetic};
for (const [name,data] of Object.entries({activity,secrets,news,cosmetic,summary:report})) writeFileSync(new URL(`${name}.json`,root),JSON.stringify(data,null,2)+'\n');
const dirs=['packages/game-core/src','packages/content/src','packages/protocol/src'];
const files=dirs.flatMap(dir=>readdirSync(dir).filter(f=>f.endsWith('.ts')).map(f=>`${dir}/${f}`));
files.push('apps/server/src/views.ts','apps/server/src/replay.ts','docs/verification/campaign-feedback-2026-10-27/run.mjs','docs/verification/balance-evaluation/run.mjs');
writeFileSync(new URL('manifest.json',root),JSON.stringify({date:'2026-10-27',rulesVersion:'1.2.0',node:process.version,config:scenarios,hashes:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2)+'\n');
console.log(JSON.stringify(report,null,2));
