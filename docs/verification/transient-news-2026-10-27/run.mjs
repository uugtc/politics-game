// Run from the project root. Finite comparisons; not an optimal-strategy search.
import { scenarios } from '../../../packages/content/src/index.ts';
import { createMatch, step, aggregateDistricts, newsEffects } from '../../../packages/game-core/src/index.ts';
import { policySets, policyKey } from '../balance-evaluation/run.mjs';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync, renameSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const started=performance.now(), folder=new URL('./after/',import.meta.url);
if(existsSync(new URL('manifest.json',folder))) renameSync(folder,new URL(`./history-${Date.now()}/`,import.meta.url));
mkdirSync(folder,{recursive:true});
const issues=['development','transit','service'], slots=['candidate','staff1','staff2','advertising'];
let simulations=0;
function strategy({response='ignore',focused=false}={}) {
  return (s,id,t)=>{
    const candidate=s.candidates.find(c=>c.id===id),block=Math.floor((t-1)/180),commands=[];
    let issue=issues[block%3];
    if(response!=='ignore') {
      const wait=response==='delay60'?60:0;
      const attention={development:0,transit:0,service:0};
      for(const n of newsEffects(s).active) if(n.tier!=='major'&&s.elapsed>=n.at+wait) attention[n.issue]+=n.boost;
      const ranked=[...issues].sort((a,b)=>attention[b]-attention[a]);
      if(attention[ranked[0]]>.005) issue=ranked[0];
    }
    for(const [index,slot] of slots.entries()) {
      const action=candidate.slots[slot].action;
      if(action?.stage==='moving'||slot==='candidate'&&action) continue;
      if(slot==='candidate'&&candidate.funds<18*60) {commands.push({type:'startAction',slot,action:{kind:'fundraise'}});continue;}
      const districtId=s.config.districts[(index+block)%4].id;
      const kind=slot==='candidate'?'speech':slot==='advertising'?'advertise':'outreach';
      const intensity=focused?'focused':'standard';
      if(action&&action.kind===kind&&action.issue===issue&&action.districtId===districtId&&(kind!=='advertise'||action.intensity===intensity))continue;
      if(kind==='speech'&&candidate.funds<2*60||kind!=='speech'&&!action&&candidate.funds<12*60)continue;
      commands.push({type:'startAction',slot,action:{kind,districtId,issue,...(kind==='advertise'?{intensity}:{})}});
    }
    return commands;
  };
}
function simulate(config,pa,pb,oa={},ob={},extra={}) {
  simulations++;
  let s=createMatch(config,extra.reverse?['b','a']:['a','b'],extra.seed??7),serial=0;
  const input=(id,command,t)=>({candidateId:id,commandId:`e-${++serial}`,applyAt:t,command});
  s=step(s,['a','b'].flatMap((id,index)=>[input(id,{type:'selectPolicies',policies:index===0?pa:pb,focus:'development'},1),input(id,{type:'ready'},1)])).state;
  const bots={a:strategy(oa),b:strategy(ob)};
  const metrics=Object.fromEntries(['a','b'].map(id=>[id,{travelSeconds:0,adPreparationSeconds:0,speechSeconds:0}]));
  const trace=[];
  for(let t=1;t<=1080;t++) {
    for(const c of s.candidates) for(const [slot,a] of Object.entries(c.slots)) {
      if(a.action?.stage==='moving') metrics[c.id][slot==='advertising'?'adPreparationSeconds':'travelSeconds']++;
      if(a.action?.stage==='working'&&a.action.kind==='speech')metrics[c.id].speechSeconds++;
    }
    const inputs=t===1080?[]:['a','b'].flatMap(id=>bots[id](s,id,t).map(c=>input(id,c,t)));
    const r=step(s,inputs); assert(r.results.every(r=>r.status==='applied'),JSON.stringify(r.results)); s=r.state;
    if(extra.trace&&[90,105,195,240,270,450,480,600,840,870,1050,1080].includes(t))trace.push({t,boosts:newsEffects(s).boosts,districts:aggregateDistricts(s)});
  }
  for(const v of s.voters) { assert(Math.abs(Object.values(v.support).reduce((a,b)=>a+b,v.abstention)-1)<1e-10);assert(Object.values(v.support).every(n=>Number.isFinite(n)&&n>=0&&n<=1)); }
  assert(s.candidates.every(c=>c.funds>=0));
  const candidates=Object.fromEntries(s.candidates.map(c=>{
    const raised=s.events.filter(e=>e.candidateId===c.id&&e.kind==='fundraise').reduce((a,e)=>a+(e.details?.payout??0),0);
    return [c.id,{funds:c.funds/60,credit:c.credibility,spent:config.balance.initialFunds+config.balance.baseIncomePerMinute*18+raised-c.funds/60,raised,...metrics[c.id]}];
  }));
  return {votes:s.result.votes,margin:s.result.votes.a-s.result.votes.b,abstention:s.result.abstention,districts:aggregateDistricts(s),candidates,...(extra.trace?{trace}:{})};
}
const policy=[];
for(const config of scenarios)for(const p of policySets)for(const mode of ['none','small','medium','both']) {
  const adjusted={...config,transientNews:mode==='both'?config.transientNews:mode==='none'?[]:config.transientNews.filter(n=>n.tier===mode)};
  policy.push({scenario:config.scenarioId,policy:policyKey(p),mode,result:simulate(adjusted,p,config.defaultPolicies)});
}
console.log(`policy/news modes: ${policy.length} games`);
const responses=[];
for(const config of scenarios)for(const p of [config.defaultPolicies,{...config.defaultPolicies,development:'development.large'}])for(const focused of [false,true])for(const response of ['ignore','instant','delay60'])for(const opponentResponse of ['ignore','instant'])
  responses.push({scenario:config.scenarioId,policy:policyKey(p),focused,response,opponentResponse,result:simulate(config,p,config.defaultPolicies,{response,focused},{response:opponentResponse})});
console.log(`response/counterplay: ${responses.length} games`);
const timing=[];
for(const config of scenarios)for(const tier of ['small','medium'])for(const at of [90,600,900])for(const enabled of [false,true]) {
  const item=config.transientNews.find(n=>n.tier===tier);
  const adjusted={...config,transientNews:enabled?[{...item,at}]:[]};
  timing.push({scenario:config.scenarioId,tier,at,enabled,result:simulate(adjusted,{...config.defaultPolicies,development:'development.large'},config.defaultPolicies,{}, {},{trace:true})});
}
const integrity=[];
for(const config of scenarios)for(const seed of [7,42]) {
  const a=simulate(config,config.defaultPolicies,config.defaultPolicies,{response:'instant'},{response:'instant'},{seed});
  const b=simulate(config,config.defaultPolicies,config.defaultPolicies,{response:'instant'},{response:'instant'},{seed,reverse:true});
  assert.deepEqual(a,b);assert.equal(a.margin,0);integrity.push({scenario:config.scenarioId,seed,result:a});
}
const range=values=>({min:Math.min(...values),max:Math.max(...values)});
const deltas=policy.filter(r=>r.mode==='both').map(r=>r.result.margin-policy.find(n=>n.scenario===r.scenario&&n.policy===r.policy&&n.mode==='none').result.margin);
const responseDeltas=responses.filter(r=>r.response!=='ignore').map(r=>{
  const base=responses.find(n=>n.scenario===r.scenario&&n.policy===r.policy&&n.focused===r.focused&&n.opponentResponse===r.opponentResponse&&n.response==='ignore');
  return {scenario:r.scenario,policy:r.policy,focused:r.focused,response:r.response,opponentResponse:r.opponentResponse,margin:r.result.margin-base.result.margin,spent:r.result.candidates.a.spent-base.result.candidates.a.spent,preparation:r.result.candidates.a.adPreparationSeconds-base.result.candidates.a.adPreparationSeconds,speech:r.result.candidates.a.speechSeconds-base.result.candidates.a.speechSeconds};
});
const summary={date:'2026-10-27',rulesVersion:'1.3.0',simulations,elapsedSeconds:(performance.now()-started)/1000,policyNewsEffect:range(deltas),responseMargin:range(responseDeltas.map(r=>r.margin)),responseSpending:range(responseDeltas.map(r=>r.spent)),responseAdPreparation:range(responseDeltas.map(r=>r.preparation)),responseSpeechSeconds:range(responseDeltas.map(r=>r.speech)),responseDeltas};
for(const [name,data]of Object.entries({policy,responses,timing,integrity,summary}))writeFileSync(new URL(`${name}.json`,folder),JSON.stringify(data,null,2)+'\n');
function sourceFiles(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(f=>f.isDirectory()?sourceFiles(`${dir}/${f.name}`):/\.(ts|tsx|css)$/.test(f.name)?[`${dir}/${f.name}`]:[]);}
const files=['packages/content/src','packages/game-core/src','packages/protocol/src','apps/web/src'].flatMap(sourceFiles);
files.push('apps/server/src/views.ts','apps/server/src/replay.ts','docs/verification/balance-evaluation/run.mjs','docs/verification/transient-news-2026-10-27/run.mjs');
const hashes=Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]));
for(const file of files) { const dest=new URL(`source/${file}`,folder);mkdirSync(new URL('.',dest),{recursive:true});copyFileSync(file,dest); }
writeFileSync(new URL('manifest.json',folder),JSON.stringify({date:'2026-10-27',rulesVersion:'1.3.0',config:scenarios,hashes},null,2)+'\n');
console.log(JSON.stringify({...summary,responseDeltas:undefined},null,2));
