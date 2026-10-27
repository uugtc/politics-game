// Run from project root: node --import tsx docs/verification/balance-evaluation/run.mjs [suite]
// Analysis only: imports the production simulation, never edits game rules.
import { scenarios as allScenarios } from '../../../packages/content/src/index.ts';
import { createMatch, step, aggregateDistricts } from '../../../packages/game-core/src/index.ts';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const scenarios = process.env.BALANCE_SCENARIO ? allScenarios.filter(s=>s.scenarioId===process.env.BALANCE_SCENARIO) : allScenarios;
assert(scenarios.length, 'Unknown BALANCE_SCENARIO');
const outputDir = process.env.BALANCE_OUTPUT_DIR ? resolve(process.env.BALANCE_OUTPUT_DIR) : fileURLToPath(new URL('.', import.meta.url));
const output = name => resolve(outputDir, `${name}.json`);
const issues = ['development', 'transit', 'service'];
const districtIds = scenarios[0].districts.map(d => d.id);
const policySets = [];
for (const d of scenarios[0].policies.filter(p => p.issue === 'development'))
for (const t of scenarios[0].policies.filter(p => p.issue === 'transit'))
for (const v of scenarios[0].policies.filter(p => p.issue === 'service'))
  if (d.cost+t.cost+v.cost <= scenarios[0].budget) policySets.push({development:d.id,transit:t.id,service:v.id});
const policyKey = p => issues.map(i => p[i].split('.')[1]).join('/');
const defaultPolicy = scenarios[0].defaultPolicies;
const eligiblePolicy = {development:'development.large',transit:'transit.maintain',service:'service.maintain'};
const carePolicy = {development:'development.phased',transit:'transit.maintain',service:'service.care'};
const byPolicyKey = k => policySets.find(p => policyKey(p) === k);
function preference(config, district, policy, issue, news = false) {
  const d = config.districts.find(d => d.id === district);
  return d.groups.reduce((sum,g) => sum+g.share*g.types.reduce((n,v) => {
    const boost = news && config.news[0]?.issue === issue ? 0.15 : 0;
    const w = (v.weights[issue]+boost)/(news && config.news.length ? 1.15 : 1);
    return n+v.share*w*v.ratings[policy[issue]];
  },0),0);
}
function bestIssue(config,district,policy,news=false) {
  return [...issues].sort((a,b)=>preference(config,district,policy,b,news)-preference(config,district,policy,a,news))[0];
}
const start = (slot,action) => ({type:'startAction',slot,action});
function bot(options={}) {
  const o={layout:'rotate',period:180,issue:'best',candidate:true,staff:true,ad:true,money:true,...options};
  let investigated=false, paid=false, published=false, changed=false;
  const surveys = new Map();
  return (s,id,t) => {
    const c=s.candidates.find(c=>c.id===id), other=id==='a'?'b':'a';
    const commands=[];
    if(o.aid && t===(o.aidAt??120)) {
      const org=s.config.organizations.find(org=>Object.values(c.policies).includes(org.policyId));
      assert(org,'Ineligible funding policy'); commands.push({type:'acceptFunding',organizationId:org.id});paid=true;
    }
    if(o.publishAt===t) {
      const e=c.evidence.find(e=>!e.published); assert(e,'Missing evidence at publication');
      commands.push({type:'publish',evidenceId:e.id});published=true;
    }
    if(o.changeAt===t && policyKey(c.policies)!==policyKey(o.changeTo)) {
      commands.push({type:'changePolicies',policies:o.changeTo});changed=true;
    }
    if(o.survey && t===94 && o.survey==='adapt') {
      assert.equal(c.polls.length,4);
      const score=p=>c.polls.reduce((sum,poll)=>{
        const population=s.config.districts.find(d=>d.id===poll.districtId).populationShare;
        return sum+population*issues.reduce((n,i)=>{
          const bins=poll.research.policies.find(x=>x.policyId===p[i]).approval;
          return n+poll.research.issueWeights[i]*bins.reduce((n,f,j)=>n+f*[-.75,-.25,0,.25,.75][j],0);
        },0);
      },0);
      const chosen=[...policySets].sort((a,b)=>score(b)-score(a))[0];
      if(policyKey(chosen)!==policyKey(c.policies)) commands.push({type:'changePolicies',policies:chosen});
    }
    if(o.idle) return commands;
    const block=Math.floor((t-1)/o.period);
    const slots=['candidate','staff1','staff2','advertising'];
    for(let index=0;index<slots.length;index++) {
      const slot=slots[index], a=c.slots[slot].action;
      if(o.omit===slot) continue;
      if(slot==='candidate'&&!o.candidate || slot.startsWith('staff')&&!o.staff || slot==='advertising'&&!o.ad) continue;
      if(slot==='staff2'&&o.investigateAt===t) {
        commands.push(start(slot,{kind:'investigate',targetId:other})); investigated=true; continue;
      }
      if(a?.kind==='investigate'||a?.kind==='poll') continue;
      if(o.survey && slot.startsWith('staff') && t<=93) {
        const index=slot==='staff1'?0:1;
        if(t===1||t===47) commands.push(start(slot,{kind:'poll',districtId:districtIds[index+(t===47?2:0)]}));
        continue;
      }
      if(a?.stage==='moving') continue;
      if(slot==='candidate'&&o.recover&&c.credibility<60&&t+90<1080) {
        if(a?.kind==='recover'||a?.kind==='fundraise')continue;
        if(c.funds>=6*60)commands.push(start(slot,{kind:'recover'}));
        else commands.push(start(slot,{kind:'fundraise'}));
        continue;
      }
      if(slot==='candidate'&&o.fundraise==='chain') {
        if(a?.kind==='fundraise'||a?.stage==='moving') continue;
        commands.push(start(slot,{kind:'fundraise',repeat:true}));
        continue;
      }
      if(slot==='candidate'&&a) continue; // finish current speech/fundraising before reassigning
      if(slot==='candidate'&&o.fundraise==='spaced') {
        if((c.fundraiseFatigue??0)===0 && c.funds<40*60) { commands.push(start(slot,{kind:'fundraise'})); continue; }
      } else if(slot==='candidate'&&o.money&&c.funds<18*60) { commands.push(start(slot,{kind:'fundraise'})); continue; }
      let districtIndex=o.layout==='concentrate'?0:index;
      if(o.layout==='rotate')districtIndex=(index+block)%4;
      const district=districtIds[districtIndex];
      let issue=o.issue==='best'?bestIssue(s.config,district,c.policies,t>600):o.issue==='mixed'?issues[block%3]:o.issue;
      if(o.layout==='spread'&&o.issue==='fixed') issue=['development','development','transit','service'][index];
      const kind=slot==='candidate'?'speech':slot==='advertising'?'advertise':'outreach';
      if(slot==='advertising'&&o.adMode==='burst') {
        if(!a&&t===1) commands.push(start(slot,{kind:'advertise',districtId:district,issue,intensity:'focused'}));
        continue;
      }
      const intensity=kind==='advertise'&&o.adMode==='focused'?'focused':'standard';
      if(a&&a.kind===kind&&a.districtId===district&&a.issue===issue&&(kind!=='advertise'||(a.intensity??'standard')===intensity)) continue;
      if(kind==='speech'&&c.funds<2*60) {
        if(o.fundraise==='spaced'?(c.fundraiseFatigue??0)===0:o.money) commands.push(start(slot,{kind:'fundraise'}));
        continue;
      }
      if(kind==='advertise'&&intensity==='focused'&&!a&&c.funds<18*60) continue;
      if(kind!=='speech'&&!a&&c.funds<12*60)continue;
      commands.push(start(slot,{kind,districtId:district,issue,...(kind==='advertise'?{intensity}:{})}));
    }
    return commands;
  };
}
const strategyOptions={
 idle:{idle:true},
 concentrated:{layout:'concentrate',issue:'development'},
 fixed_spread:{layout:'spread',issue:'fixed'},
 rotate_development:{issue:'development'},
 rotate_mixed:{issue:'mixed'},
 rotate_best:{},
 lean_rotate:{ad:false},
 staff_rotate:{ad:false,candidate:false},
 candidate_rotate:{ad:false,staff:false},
 rotate_90:{period:90},
 rotate_300:{period:300},
 rotate_unmanaged:{money:false},
 rotate_focused:{issue:'mixed',adMode:'focused'},
 rotate_spaced:{issue:'mixed',fundraise:'spaced'},
};
let simulations=0;
function run(config,pa,pb,oa={},ob={},extra={}) {
  let s=createMatch(config,extra.reverse?['b','a']:['a','b'],extra.seed??7), serial=0, inputCount=0;
  const wrap=(id,command,at)=>({candidateId:id,commandId:`cmd-${++serial}`,applyAt:at,command});
  const prep=['a','b'].flatMap((id,i)=>[wrap(id,{type:'selectPolicies',policies:i===0?pa:pb,focus:'development'},1),wrap(id,{type:'ready'},1)]);
  let r=step(s,prep);assert(r.results.every(r=>r.status==='applied'));s=r.state;
  const bots={a:typeof oa==='function'?oa:bot(oa),b:typeof ob==='function'?ob:bot(ob)};
  const trace=[];const log=[];
  for(let t=1;t<=1080;t++) {
    const inputs=t===1080?[]:['a','b'].flatMap(id=>bots[id](s,id,t).map(cmd=>wrap(id,cmd,t)));
    inputCount+=inputs.length;
    r=step(s,inputs);
    const rejects=r.results.filter(r=>r.status!=='applied');
    assert.equal(rejects.length,0,JSON.stringify({t,pa,pb,oa,ob,rejects}));s=r.state;
    if(extra.log)log.push(...inputs);
    if(extra.trace&&t%30===0)trace.push({t,districts:aggregateDistricts(s),funds:s.candidates.map(c=>({id:c.id,value:c.funds/60,credit:c.credibility}))});
  }
  assert.equal(s.result.reason,'vote');
  const ds=aggregateDistricts(s);
  for(const v of s.voters) assert(Math.abs(v.support.a+v.support.b+v.abstention-1)<1e-10);
  const result={votes:s.result.votes,margin:s.result.votes.a-s.result.votes.b,
    expectedMargin:s.voters.reduce((n,v)=>n+v.population*(v.support.a-v.support.b),0),
    districts:ds,abstention:s.result.abstention,inputCount,
    candidates:Object.fromEntries(s.candidates.map(c=>[c.id,{funds:c.funds/60,credit:c.credibility,policy:policyKey(c.policies),payments:c.receipts.length,exposed:c.contract?.exposed??false,polls:c.polls.length,
      stopped:s.events.filter(e=>e.candidateId===c.id&&['funds','stopped'].includes(e.kind)).map(e=>({at:e.at,kind:e.kind})),
      actions:s.events.filter(e=>e.candidateId===c.id&&e.kind==='action').reduce((n,e)=>{const k=e.details?.action?.kind;n[k]=(n[k]??0)+1;return n;},{}),
      fundraising:{count:s.events.filter(e=>e.candidateId===c.id&&e.kind==='fundraise').length,amount:s.events.filter(e=>e.candidateId===c.id&&e.kind==='fundraise').reduce((n,e)=>n+(e.details?.payout??0),0),fatigue:c.fundraiseFatigue},
      focusedAds:s.events.filter(e=>e.candidateId===c.id&&e.kind==='action'&&e.details?.action?.intensity==='focused').length}]))};
  if(extra.trace)result.trace=trace;
  if(extra.log)result.inputs=log;
  simulations++;return result;
}
function save(name,records,meta={}) {
  mkdirSync(outputDir,{recursive:true});
  writeFileSync(output(name),JSON.stringify({suite:name,generatedAt:new Date().toISOString(),records,...meta}));
  console.log(`${name}: ${records.length} records; ${simulations} simulations in process`);
}
const suite=process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url) ? process.argv[2]??'all' : '';
const selected=name=>suite==='all'||suite===name;
const rankings=()=>JSON.parse(readFileSync(output('policies'))).records;
function topPolicy(config,regime='rotate_mixed') {
  const all=rankings(); assert.equal(all.length,scenarios.length*2*policySets.length**2,'Complete policies suite for the same content and scenario selection first');
  const rr=all.filter(r=>r.scenario===config.scenarioId&&r.regime===regime);
  const scores=policySets.map(p=>({p,key:policyKey(p),score:rr.filter(r=>r.pa===policyKey(p)).reduce((n,r)=>n+r.result.margin,0)}));
  return scores.sort((a,b)=>b.score-a.score)[0].p;
}
if(selected('policies')) {
 const records=[];
 for(const config of scenarios)for(const regime of ['idle','rotate_mixed']) {
  for(const pa of policySets)for(const pb of policySets) records.push({scenario:config.scenarioId,regime,pa:policyKey(pa),pb:policyKey(pb),result:run(config,pa,pb,strategyOptions[regime],strategyOptions[regime])});
  save('policies',records,{policySets});
 }
}
if(selected('strategies')) {
 const records=[];
 for(const config of scenarios)for(const policies of [defaultPolicy,topPolicy(config)]) {
  for(const [sa,oa]of Object.entries(strategyOptions))for(const [sb,ob]of Object.entries(strategyOptions)) records.push({scenario:config.scenarioId,policy:policyKey(policies),sa,sb,result:run(config,policies,policies,oa,ob)});
  save('strategies',records,{strategies:strategyOptions});
 }
}
if(selected('actions')) {
 const records=[];
 for(const config of scenarios)for(const p of policySets)for(const district of districtIds)for(const issue of issues)for(const kind of ['speech','outreach','advertise']) {
  const slot={speech:'candidate',outreach:'staff1',advertise:'advertising'}[kind];
  const commands=(s,id,t)=>t===1?[start(slot,{kind,districtId:district,issue,...(kind==='speech'?{repeat:true}:{})})]:[];
  records.push({scenario:config.scenarioId,policy:policyKey(p),district,issue,kind,result:run(config,p,p,commands,{idle:true})});
 }
 save('actions',records);
}
if(selected('secrets')) {
 const records=[];
 const times=[222,239,240,241,300,359,360,361,480,600,720,840,900,960,990,1020,1050,1070,1079];
 for(const config of scenarios)for(const p of [eligiblePolicy,carePolicy])for(const ad of [false,true]) {
  const base={ad};
  for(const aid of [false,true]) records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid,mode:'baseline',result:run(config,p,p,{...base,aid},base)});
  records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid:false,mode:'false_investigation',result:run(config,p,p,base,{...base,investigateAt:131})});
  records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid:true,mode:'evidence_only',result:run(config,p,p,{...base,aid:true},{...base,investigateAt:131})});
  for(const publishAt of times)for(const recover of [false,true]) records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid:true,mode:'publish',publishAt,recover,result:run(config,p,p,{...base,aid:true,recover},{...base,investigateAt:131,publishAt})});
  save('secrets',records);
 }
}
if(selected('changes')) {
 const records=[];
 for(const config of scenarios) {
  const best=topPolicy(config),opponent=best;
  for(const p of policySets) {
   for(const mode of ['stay','best_initial','survey_only','survey_adapt']) {
    const pa=mode==='best_initial'?best:p;
    const oa={issue:'mixed',...(mode==='survey_only'?{survey:'only'}:mode==='survey_adapt'?{survey:'adapt'}:{})};
    records.push({scenario:config.scenarioId,initial:policyKey(p),target:policyKey(best),mode,result:run(config,pa,opponent,oa,{issue:'mixed'})});
   }
   if(policyKey(p)!==policyKey(best))for(const changeAt of [1,120,300,480,600,900,1019,1020])for(const recover of [false,true])
    records.push({scenario:config.scenarioId,initial:policyKey(p),target:policyKey(best),mode:'change',changeAt,recover,result:run(config,p,opponent,{issue:'mixed',changeAt,changeTo:best,recover},{issue:'mixed'})});
  }
  save('changes',records);
 }
}
if(selected('ablation')) {
 const records=[];
 for(const config of scenarios)for(const p of [defaultPolicy,eligiblePolicy,topPolicy(config)]) {
  for(const mode of ['base','no_ad','no_candidate','no_staff1','no_staff2','no_money','no_news']) {
   const testConfig=mode==='no_news'?{...config,news:[],transientNews:[]}:config;
   const oa=mode==='no_ad'?{ad:false}:mode==='no_candidate'?{candidate:false}:mode==='no_staff1'?{omit:'staff1'}:mode==='no_staff2'?{omit:'staff2'}:mode==='no_money'?{money:false}:{};
   records.push({scenario:config.scenarioId,policy:policyKey(p),mode,result:run(testConfig,p,p,oa,{})});
  }
 }
 save('ablation',records);
}
if(selected('sensitivity')) {
 const records=[];
 const parameters={awarenessRate:[.0048,.0072],understandingRate:[.0096,.0144],supportTimeConstant:[30,60],adPerMinute:[4,8],adContact:[.45,.75],focusedAdPerMinute:[12,24],focusedAdContact:[1.2,2.4],fundraiseFatigueStep:[2,4],fundraiseRecoverSeconds:[120,240],staffContact:[.36,.54],speechContact:[.8,1.2],exposurePenalty:[10,15,25,30],recoverGain:[4,6],policyPenalty:[0,10],temperature:[.4,.6]};
 for(const config of scenarios)for(const [parameter,values]of Object.entries(parameters))for(const value of values) {
  const modified={...config,balance:{...config.balance,[parameter]:value}};
  const p=topPolicy(config);
  for(const match of ['full_vs_lean','best_vs_default','exposed_no_recovery','exposed_recovery','policy_change']) {
   const secret=match.startsWith('exposed');
   const pa=secret||match==='policy_change'?eligiblePolicy:p, pb=secret?eligiblePolicy:match==='best_vs_default'?defaultPolicy:p;
   const oa=secret?{aid:true,recover:match==='exposed_recovery'}:match==='policy_change'?{issue:'mixed',changeAt:480,changeTo:p}:{};
   const ob=secret?{investigateAt:131,publishAt:900}:match==='full_vs_lean'?{ad:false}:match==='policy_change'?{issue:'mixed'}:{};
   records.push({scenario:config.scenarioId,parameter,value,match,result:run(modified,pa,pb,oa,ob)});
  }
 }
 for(const config of scenarios) {
  const p=topPolicy(config);
  for(const match of ['full_vs_lean','best_vs_default','exposed_no_recovery','exposed_recovery','policy_change']) {
   const secret=match.startsWith('exposed');
   const pa=secret||match==='policy_change'?eligiblePolicy:p, pb=secret?eligiblePolicy:match==='best_vs_default'?defaultPolicy:p;
   const oa=secret?{aid:true,recover:match==='exposed_recovery'}:match==='policy_change'?{issue:'mixed',changeAt:480,changeTo:p}:{};
   const ob=secret?{investigateAt:131,publishAt:900}:match==='full_vs_lean'?{ad:false}:match==='policy_change'?{issue:'mixed'}:{};
   records.push({scenario:config.scenarioId,parameter:'baseline',value:0,match,result:run(config,pa,pb,oa,ob)});
  }
 }
 save('sensitivity',records);
}
if(selected('integrity')) {
 const records=[];
 for(const config of scenarios) {
  const p=topPolicy(config);
  const baseline=run(config,p,defaultPolicy,{}, {ad:false},{trace:true,log:true});
  const repeat=run(config,p,defaultPolicy,{}, {ad:false},{trace:true,log:true});
  const reverse=run(config,p,defaultPolicy,{}, {ad:false},{reverse:true});
  const swapped=run(config,defaultPolicy,p,{ad:false},{});
  const seed=run(config,p,defaultPolicy,{}, {ad:false},{seed:8});
  assert.deepEqual(baseline,repeat);assert.deepEqual(baseline.votes,reverse.votes);assert.equal(baseline.margin,-swapped.margin);assert.deepEqual(baseline.votes,seed.votes);
  records.push({scenario:config.scenarioId,repeat:true,reverseOrder:true,swappedSides:true,seedSameNumeric:true,result:baseline});
 }
 save('integrity',records);
}
if(selected('policies_best')) {
 const records=[];
 for(const config of scenarios) {
  for(const pa of policySets)for(const pb of policySets)records.push({scenario:config.scenarioId,regime:'rotate_best',pa:policyKey(pa),pb:policyKey(pb),result:run(config,pa,pb,{}, {})});
  save('policies_best',records);
 }
}
if(selected('timing')) {
 const records=[];
 for(const config of scenarios) {
  for(let publishAt=960;publishAt<=1020;publishAt++)for(const recover of [false,true])records.push({scenario:config.scenarioId,publishAt,recover,result:run(config,eligiblePolicy,eligiblePolicy,{aid:true,recover},{investigateAt:131,publishAt})});
  save('timing',records);
 }
}
if(selected('funding')) {
 const records=[];
 for(const config of scenarios)for(const p of [eligiblePolicy,carePolicy])for(const ad of [false,true]) {
  for(let aidAt=120;aidAt<=600;aidAt+=60)records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aidAt,result:run(config,p,p,{ad,aid:true,aidAt},{ad})});
 }
 save('funding',records);
}
if(selected('strong_secrets')) {
 const records=[];
 for(const config of scenarios)for(const p of [eligiblePolicy,carePolicy])for(const ad of [false,true]) {
  const base={ad,issue:'mixed'};
  for(const aid of [false,true])records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid,mode:'baseline',result:run(config,p,p,{...base,aid},base)});
  records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid:false,mode:'false_investigation',result:run(config,p,p,base,{...base,investigateAt:131})});
  records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid:true,mode:'evidence_only',result:run(config,p,p,{...base,aid:true},{...base,investigateAt:131})});
  for(const publishAt of [222,900,990])for(const recover of [false,true])records.push({scenario:config.scenarioId,policy:policyKey(p),ad,aid:true,mode:'publish',publishAt,recover,result:run(config,p,p,{...base,aid:true,recover},{...base,investigateAt:131,publishAt})});
 }
 save('strong_secrets',records);
}
if(selected('policy_tradeoff')) {
 const records=[];
 for(const config of scenarios)for(const p of [eligiblePolicy,carePolicy])for(const aid of [false,true])records.push({scenario:config.scenarioId,policy:policyKey(p),aid,opponent:policyKey(topPolicy(config)),result:run(config,p,topPolicy(config),{aid,issue:'mixed'},{issue:'mixed'})});
 save('policy_tradeoff',records);
}
if(selected('saturation')) {
 const records=[];
 for(const config of scenarios)for(const p of policySets)for(const district of districtIds)for(const issue of issues) {
  const firstIssue=bestIssue(config,district,p);
  const actor=(active)=>(s,id,t)=>t===1?[start('candidate',{kind:'speech',districtId:district,issue:firstIssue,repeat:true})]:t===601?[{type:'stopAction',slot:'candidate'}]:t===602&&active?[start('candidate',{kind:'speech',districtId:district,issue,repeat:true})]:[];
  records.push({scenario:config.scenarioId,policy:policyKey(p),district,firstIssue,issue,result:run(config,p,p,actor(true),actor(false))});
 }
 save('saturation',records);
}
if(selected('tactics')) {
 const records=[];
 for (const config of scenarios) {
 const idle={idle:true};
 const standard={issue:'mixed'};
 const focused={issue:'mixed',adMode:'focused'};
 const add=(label,result,extra={})=>records.push({label,scenario:config.scenarioId,...extra,result});
 add('both_standard',run(config,defaultPolicy,defaultPolicy,standard,standard));
 add('a_focused_b_standard',run(config,defaultPolicy,defaultPolicy,focused,standard));
 add('a_burst_b_standard',run(config,defaultPolicy,defaultPolicy,{issue:'mixed',adMode:'burst'},standard));
 add('a_no_ad_b_standard',run(config,defaultPolicy,defaultPolicy,{issue:'mixed',ad:false},standard));
 add('both_focused',run(config,defaultPolicy,defaultPolicy,focused,focused));
 add('a_chain_b_threshold',run(config,defaultPolicy,defaultPolicy,{issue:'mixed',fundraise:'chain'},standard));
 add('a_spaced_b_threshold',run(config,defaultPolicy,defaultPolicy,{issue:'mixed',fundraise:'spaced'},standard));
 add('a_no_money_b_threshold',run(config,defaultPolicy,defaultPolicy,{issue:'mixed',money:false},standard));
 add('both_spaced',run(config,defaultPolicy,defaultPolicy,{issue:'mixed',fundraise:'spaced'},{issue:'mixed',fundraise:'spaced'}));
 add('both_chain',run(config,defaultPolicy,defaultPolicy,{issue:'mixed',fundraise:'chain'},{issue:'mixed',fundraise:'chain'}));
 for(const adMode of [undefined,'focused']) {
  const style={issue:'mixed',...(adMode?{adMode}:{})};
  const name=adMode??'standard';
  add(`no_aid_${name}`,run(config,eligiblePolicy,eligiblePolicy,style,style),{adMode:name});
  add(`aid_hidden_${name}`,run(config,eligiblePolicy,eligiblePolicy,{...style,aid:true},style),{adMode:name});
  add(`both_aid_${name}`,run(config,eligiblePolicy,eligiblePolicy,{...style,aid:true},{...style,aid:true}),{adMode:name});
  add(`exposed_${name}`,run(config,eligiblePolicy,eligiblePolicy,{...style,aid:true,recover:true},{...style,investigateAt:131,publishAt:900}),{adMode:name});
 }
 const district=districtIds[0];
 const ranked=[...issues].sort((a,b)=>preference(config,district,defaultPolicy,b)-preference(config,district,defaultPolicy,a));
 for(const issue of [ranked[0],ranked.at(-1)]) {
  for(const at of [1,600]) {
   const actor=(s,id,t)=>t===at?[start('advertising',{kind:'advertise',districtId:district,issue,intensity:'focused'})]:[];
   add(`burst_${issue}_at_${at}`,run(config,defaultPolicy,defaultPolicy,actor,idle),{issue,at});
  }
  const withSpeech=(adAt,adIntensity)=>(s,id,t)=>{
   if(t===1) {
    const commands=[start('candidate',{kind:'speech',districtId:district,issue,repeat:true})];
    if(adAt===1) commands.push(start('advertising',{kind:'advertise',districtId:district,issue,intensity:adIntensity}));
    return commands;
   }
   return t===adAt?[start('advertising',{kind:'advertise',districtId:district,issue,intensity:adIntensity})]:[];
  };
  add(`speech_early_focused_${issue}`,run(config,defaultPolicy,defaultPolicy,withSpeech(1,'focused'),idle),{issue});
  add(`speech_late_focused_${issue}`,run(config,defaultPolicy,defaultPolicy,withSpeech(600,'focused'),idle),{issue});
  add(`speech_standard_ad_${issue}`,run(config,defaultPolicy,defaultPolicy,withSpeech(1,'standard'),idle),{issue});
 }
 assert.equal(records.find(r=>r.label==='both_standard').result.margin,0);
 }
 save('tactics',records,{prototype:true,note:'2026-10-25 prototype coefficients. Selected scenarios; not a full-strategy optimum.'});
}
export { run, bot, policySets, policyKey, strategyOptions };
if(selected('news')) {
 const records=[];
 for(const config of scenarios)for(const p of policySets)for(const enabled of [false,true])records.push({scenario:config.scenarioId,policy:policyKey(p),enabled,result:run(enabled?config:{...config,news:[],transientNews:[]},p,topPolicy(config),{issue:'mixed'},{issue:'mixed'})});
 save('news',records);
}
if(suite==='all') {
 const sourceFiles=['packages/game-core/src','packages/content/src'].flatMap(dir=>readdirSync(dir).filter(f=>f.endsWith('.ts')).map(f=>`${dir}/${f}`));
 const hashes=Object.fromEntries(sourceFiles.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]));
 writeFileSync(output('manifest'),JSON.stringify({evaluationVersion:2,generatedAt:new Date().toISOString(),node:process.version,config:scenarios,policySets,strategies:strategyOptions,hashes,scriptHash:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex')},null,2));
}
