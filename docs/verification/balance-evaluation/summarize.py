"""Derive compact, auditable aggregates from completed simulation suites."""
import json, pathlib, statistics, collections, sys
root = pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else pathlib.Path(__file__).parent
load = lambda name: json.loads((root / f'{name}.json').read_text())['records']
mean = lambda xs: round(statistics.mean(xs), 3)
def rank(rows,key):
    buckets=collections.defaultdict(list)
    for row in rows: buckets[row[key]].append(row['result']['margin'])
    return sorted([{'name':k,'n':len(v),'wins':sum(x>0 for x in v),'draws':sum(x==0 for x in v),'losses':sum(x<0 for x in v),'meanMargin':mean(v),'worstMargin':min(v),'bestMargin':max(v),'score':mean([1 if x>0 else .5 if x==0 else 0 for x in v])}for k,v in buckets.items()],key=lambda x:-x['meanMargin'])
summary={'counts':{}}
for name in ['policies','strategies','actions','secrets','changes','ablation','sensitivity','integrity','timing','policies_best','funding','strong_secrets','policy_tradeoff','saturation','news','tactics']:
    if (root/f'{name}.json').exists(): summary['counts'][name]=len(load(name))
if (root/'policies.json').exists():
    rows=load('policies')+(load('policies_best') if (root/'policies_best.json').exists() else []); summary['policyRanks']={}
    for scenario,regime in sorted({(r['scenario'],r['regime'])for r in rows}):
        summary['policyRanks'][f'{scenario}:{regime}']=rank([r for r in rows if (r['scenario'],r['regime'])==(scenario,regime) and r['pa']!=r['pb']],'pa')
if (root/'strategies.json').exists():
    rows=[r for r in load('strategies') if r['sa']!=r['sb']];summary['strategyRanks']=rank(rows,'sa');summary['strategyByScenario']={}
    for scenario,policy in sorted({(r['scenario'],r['policy'])for r in rows}):
        summary['strategyByScenario'][f'{scenario}:{policy}']=rank([r for r in rows if (r['scenario'],r['policy'])==(scenario,policy)],'sa')
if (root/'secrets.json').exists():
    rows=load('secrets'); summary['secrets']=[]
    for key in sorted({(r['scenario'],r['policy'],r['ad'])for r in rows}):
        group=[r for r in rows if (r['scenario'],r['policy'],r['ad'])==key]
        baseline={r['aid']:r['result']['margin']for r in group if r['mode']=='baseline'}
        item={'scenario':key[0],'policy':key[1],'ad':key[2],'noAid':baseline[False],'aid':baseline[True], 'falseInvestigation':next(r['result']['margin']for r in group if r['mode']=='false_investigation'),'evidenceOnly':next(r['result']['margin']for r in group if r['mode']=='evidence_only')}
        for recovery in [False,True]:
            samples=[{'at':r['publishAt'],'margin':r['result']['margin'],'credit':r['result']['candidates']['a']['credit']}for r in group if r['mode']=='publish' and r['recover']==recovery]
            item['recover' if recovery else 'noRecovery']={'bestForInvestigator':min(samples,key=lambda r:r['margin']),'samples':samples}
        summary['secrets'].append(item)
if (root/'ablation.json').exists():
    rows=load('ablation');summary['ablation']=[{'scenario':r['scenario'],'policy':r['policy'],'mode':r['mode'],'margin':r['result']['margin'],'aFunds':r['result']['candidates']['a']['funds'],'stops':len(r['result']['candidates']['a']['stopped'])}for r in rows]
if (root/'changes.json').exists():
    rows=load('changes');summary['changes']=[]
    for scenario in sorted({r['scenario']for r in rows}):
        group=[r for r in rows if r['scenario']==scenario]
        base={r['initial']:r['result']['margin']for r in group if r['mode']=='stay'}
        for mode in ['survey_only','survey_adapt']:
            rr=[r for r in group if r['mode']==mode]
            delta=[r['result']['margin']-base[r['initial']]for r in rr]
            summary['changes'].append({'scenario':scenario,'mode':mode,'meanDelta':mean(delta),'minDelta':min(delta),'maxDelta':max(delta),'improves':sum(d>0 for d in delta),'n':len(delta),'chosenPolicies':dict(collections.Counter(r['result']['candidates']['a']['policy']for r in rr))})
        for recover in [False,True]:
            for time in sorted({r['changeAt']for r in group if r['mode']=='change'}):
                rr=[r for r in group if r['mode']=='change' and r['changeAt']==time and r['recover']==recover]
                delta=[r['result']['margin']-base[r['initial']]for r in rr]
                summary['changes'].append({'scenario':scenario,'mode':'change','at':time,'recover':recover,'meanDelta':mean(delta),'minDelta':min(delta),'maxDelta':max(delta),'improves':sum(d>0 for d in delta),'n':len(delta)})
if (root/'actions.json').exists():
    rows=load('actions');summary['negativeActions']=[{'scenario':r['scenario'],'policy':r['policy'],'district':r['district'],'issue':r['issue'],'kind':r['kind'],'margin':r['result']['margin']}for r in rows if r['result']['margin']<0]
if (root/'sensitivity.json').exists():
    rows=load('sensitivity');summary['sensitivity']=[]
    for param,value,match in sorted({(r['parameter'],r['value'],r['match'])for r in rows}):
        rr=[r for r in rows if (r['parameter'],r['value'],r['match'])==(param,value,match)]
        summary['sensitivity'].append({'parameter':param,'value':value,'match':match,'meanMargin':mean([r['result']['margin']for r in rr]),'minMargin':min(r['result']['margin']for r in rr),'maxMargin':max(r['result']['margin']for r in rr)})
(root/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print(json.dumps({k:v for k,v in summary.items()if k in ['counts','strategyRanks']},ensure_ascii=False,indent=2))
