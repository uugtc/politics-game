// 2.0 only. Run with node --import tsx .../mayor-run.mjs smoke|all
import { mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { mayorScenarios, mayorIssues, validateMayorPledges, countMayorPledgeSets } from '../../../packages/content/src/index.ts';
import { createMatch, step } from '../../../packages/game-core/src/index.ts';
const suite = process.argv[2] ?? 'smoke';
assert(['smoke','all'].includes(suite));
const stamp = new Date().toISOString().replace(/[:.]/g,'-');
const output = resolve(process.env.MAYOR_BALANCE_OUTPUT ?? `docs/verification/mayor-expansion-2026-11-04/results-${stamp}`);
assert(!existsSync(output), 'Use a fresh output directory; existing evidence is never overwritten.');
mkdirSync(output,{recursive:true});
const files=[];
function walk(path) { for (const e of readdirSync(path,{withFileTypes:true})) { const p=join(path,e.name); if(e.isDirectory())walk(p);else if(p.endsWith('.ts'))files.push(p); } }
for (const root of ['packages/content/src','packages/game-core/src','packages/protocol/src'])walk(root);
files.push('docs/verification/balance-evaluation/mayor-run.mjs');
const hashes={};
for(const path of files){ hashes[path]=createHash('sha256').update(readFileSync(path)).digest('hex'); const dest=join(output,'source',path);mkdirSync(resolve(dest,'..'),{recursive:true});copyFileSync(path,dest); }
const manifest={rulesVersion:'2.0.0',startedAt:new Date().toISOString(),node:process.version,suite,sourceHashes:hashes,legalPledgeCounts:Object.fromEntries(mayorScenarios.map(c=>[c.scenarioId,countMayorPledgeSets(c.mayor)])),scope:'Finite scripted comparisons, not all pledge sets or strategies; bots use own state and public content only.'};
writeFileSync(join(output,'manifest.json'),JSON.stringify(manifest,null,2));
let serial=0;
function run(config, label, options={}) {
  const started=performance.now(); let s=createMatch(config,options.reverse?['b','a']:['a','b'],7);const inputs=[];const snapshots=[];
  const pledges=options.pledges??config.mayor.defaultPledges;
  assert(validateMayorPledges(config.mayor,pledges).valid);
  const wrap=(id,command,at)=>({candidateId:id,commandId:`eval-${++serial}`,applyAt:at,appliedTick:s.preparationElapsed+s.elapsed+1,command});
  const prep=['a','b'].flatMap(id=>[wrap(id,{type:'mayorPledges',pledges},1),wrap(id,{type:'ready'},1)]);
  s=step(s,prep).state;inputs.push(...prep);
  const districts=config.districts.map(d=>d.id), issue=config.mayor.policies.find(p=>pledges.includes(p.id))?.issue??'employment';
  let published=false, boosted=false;
  for(let t=1;t<=1200;t++){
    const commands=[];
    for(const id of ['a','b']){
      const c=s.mayor.candidates.find(c=>c.id===id);
      if(t===1 && options.layout!=='idle'){
        const counts=options.layout==='concentrated'?[90,0,0]:[30,30,30];
        counts.forEach((people,i)=>{if(people)commands.push(wrap(id,{type:'mayorOrder',id:`region-${i}`,kind:'outreach',people,districtId:districts[i],issue},t));});
        if(options.donations!==false)commands.push(wrap(id,{type:'mayorOrder',id:'fund',kind:'fundraise',people:10,districtId:districts[3]},t));
      }
      if(options.layout!=='idle' && (t===1||t%180===1))commands.push(wrap(id,{type:'mayorCandidate',kind:'speech',districtId:districts[Math.floor((t-1)/180)%4],issue,repeat:true},t));
      if(id==='a'&&options.feature&&t===options.at){
        if(options.feature==='funding')commands.push(wrap(id,{type:'mayorDeal',organizationId:options.organization},t));
        if(options.feature==='hire')commands.push(wrap(id,{type:'mayorHire',districtId:options.district},t));
        if(options.feature==='bribe'){
          commands.push(wrap(id,{type:'mayorOrder',id:'region-0',kind:'outreach',people:10,districtId:districts[0],issue},t));
          commands.push(wrap(id,{type:'mayorOrder',id:'bribe',kind:'bribe',people:20,districtId:options.district,organizationId:options.organization},t));
        }
      }
      if(id==='b'&&options.counter&&t===options.at+1){
        commands.push(wrap(id,{type:'mayorOrder',id:'region-0',kind:'outreach',people:10,districtId:districts[0],issue},t));
        commands.push(wrap(id,{type:'mayorOrder',id:'investigate',kind:options.feature==='funding'?'financeInvestigate':'fieldInvestigate',people:20,...(options.feature==='funding'?{}:{districtId:options.district})},t));
      }
      if(id==='b'&&options.counter&&!published&&t>=options.at+70&&c.evidence.some(e=>!e.published)){
        for(const e of c.evidence.filter(e=>!e.published))commands.push(wrap(id,{type:'mayorPublish',evidenceId:e.id},t));published=true;
      }
      if(id==='a'&&options.feature==='hire'&&!boosted&&c.hires.some(h=>h.startsAt<=s.elapsed&&h.endsAt>s.elapsed)){
        commands.push(wrap(id,{type:'mayorOrder',id:'region-0',kind:'outreach',people:50,districtId:districts[0],issue},t));boosted=true;
      }
      if((id==='a'&&options.feature==='bribe'||id==='b'&&options.counter)&&t===options.at+90&&c.tasks.find(task=>task.id==='region-0')?.normal===10){
        commands.push(wrap(id,{type:'mayorOrder',id:'region-0',kind:'outreach',people:30,districtId:districts[0],issue},t));
      }
    }
    const r=step(s,t===1200?[]:commands);s=r.state;inputs.push(...(t===1200?[]:commands));
    assert(r.results.every(r=>r.status==='applied'),JSON.stringify({label,t,results:r.results,commands}));
    assert(s.mayor.voters.every(v=>Math.abs(Object.values(v.support).reduce((a,b)=>a+b,0)+v.abstention-1)<1e-8&&v.donationRemaining>=-1e-8));
    for(const c of s.mayor.candidates){const n=c.tasks.reduce((n,t)=>n+t.normal+t.hires.reduce((n,h)=>n+h.people,0),0);assert(n<=100+c.hires.filter(h=>h.startsAt<=s.elapsed&&h.endsAt>s.elapsed).reduce((n,h)=>n+h.people,0));assert(c.funds>=-1e-8&&c.debt>=-1e-8);}
    if(t%120===0)snapshots.push({at:t,districts:s.mayor.outlook.districts,resources:s.mayor.candidates.map(c=>({id:c.id,funds:c.funds,debt:c.debt,credibility:c.credibility}))});
  }
  assert(s.result.reason==='vote');
  if(options.counter)assert(published,`Counter evidence was not published: ${label}`);
  const summary={label,scenario:config.scenarioId,options,result:s.result,resources:s.mayor.candidates.map(c=>({id:c.id,funds:c.funds,debt:c.debt,credibility:c.credibility,donations:c.donations,funding:c.funding,spent:c.spent})),cases:s.mayor.cases,elapsedMs:performance.now()-started};
  writeFileSync(join(output,`${label}.json`),JSON.stringify({summary,config,seed:7,inputs,snapshots},null,2));
  return summary;
}
const results=[],started=performance.now();
function add(c,label,o={}){const result=run(c,`${c.scenarioId}-${label}`,o);results.push(result);writeFileSync(join(output,'summary.json'),JSON.stringify(results,null,2));process.stdout.write(`${results.length}: ${result.label} ${Math.round(result.elapsedMs)}ms\n`);}
for(const c of (suite==='smoke'?[mayorScenarios[0]]:mayorScenarios)){
  add(c,'baseline');
  if(suite==='smoke')continue;
  add(c,'no-donations',{donations:false});add(c,'concentrated',{layout:'concentrated'});add(c,'idle',{layout:'idle'});
  for(const org of c.mayor.organizations){
    const required=org.requiredAny[0], selected=required?[required,...c.mayor.defaultPledges.filter(id=>id!==required&&!c.mayor.policies.find(p=>p.id===required).conflicts.includes(id)&&!org.forbidden.includes(id))]:[...c.mayor.defaultPledges];
    add(c,`${org.id}-control`,{pledges:selected});
    for(const counter of [false,true])add(c,`${org.id}-funding-${counter?'counter':'free'}`,{pledges:selected,feature:'funding',organization:org.id,at:120,counter});
    // Every organization is exercised as a buying intermediary; timing is expanded below for care.
    for(const counter of [false,true])add(c,`${org.id}-bribe-${counter?'counter':'free'}`,{pledges:selected,feature:'bribe',organization:org.id,district:org.districts[0],at:360,counter});
  }
  for(const at of [120,600,1000])for(const counter of [false,true])add(c,`hire-${at}-${counter?'counter':'free'}`,{feature:'hire',district:'suburban',at,counter});
  for(const at of [120,1000])for(const counter of [false,true])add(c,`care-bribe-${at}-${counter?'counter':'free'}`,{feature:'bribe',organization:'care',district:'suburban',at,counter});
}
manifest.finishedAt=new Date().toISOString();manifest.matches=results.length;manifest.elapsedMs=performance.now()-started;
writeFileSync(join(output,'manifest.json'),JSON.stringify(manifest,null,2));
process.stdout.write(JSON.stringify({output,matches:results.length,elapsedMs:manifest.elapsedMs,legalPledgeCounts:manifest.legalPledgeCounts})+'\n');
