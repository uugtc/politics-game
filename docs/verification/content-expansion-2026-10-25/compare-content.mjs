// Run from the project root. The engine and economic settings stay fixed;
// compare resident composition and the policy addition independently.
import { scenarios } from '../../../packages/content/src/index.ts';
import { scenarios as before } from './before/packages/content/src/index.ts';
import { run, policyKey } from '../balance-evaluation/run.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const opponent = {development:'development.phased',transit:'transit.expand',service:'service.maintain'};
const portfolios = [
  opponent,
  {...opponent,transit:'transit.maintain'},
  {...opponent,transit:'transit.maintain',service:'service.care'},
  {...opponent,development:'development.large',transit:'transit.maintain'},
  {...opponent,transit:'transit.demand',service:'service.care'},
];
const records=[];
for (const current of scenarios) {
  const old = before.find(s=>s.scenarioId===current.scenarioId);
  const oldShares = current.districts.map((d,i)=>({...d,groups:d.groups.map((g,j)=>({...g,
    share:old.districts[i].groups[j].share,
    types:g.types.map((t,k)=>({...t,share:old.districts[i].groups[j].types[k].share})),
  }))}));
  const variants = {
    before:old,
    composition_only:{...current,policies:old.policies},
    policy_only:{...current,districts:oldShares},
    both:current,
  };
  for (const [variant,config] of Object.entries(variants)) {
    for (const [regime,options] of Object.entries({idle:{idle:true},rotate_mixed:{issue:'mixed'},rotate_focused:{issue:'mixed',adMode:'focused'}})) {
      for (const p of portfolios) {
        if(!Object.values(p).every(id=>config.policies.some(choice=>choice.id===id)))continue;
        records.push({scenario:current.scenarioId,variant,regime,policy:policyKey(p),opponent:policyKey(opponent),result:run(config,p,opponent,options,options)});
      }
    }
  }
  console.log(current.scenarioId,records.length);
}
writeFileSync(new URL('./content-comparison.json',import.meta.url),JSON.stringify({
  generatedAt:new Date().toISOString(),records,
  scriptHash:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),
  note:'Fixed opponent, five candidate portfolios (four without the new policy), three activity regimes, four content variants. Both sides use identical actions; no aid or investigation. Final all-suite manifests identify the unchanged engine.',
}));
