import json, pathlib, hashlib, sys
root=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else pathlib.Path(__file__).parent
manifest=json.loads((root/'manifest.json').read_text())
S=len(manifest['config']);P=len(manifest['policySets']);K=len(manifest['strategies'])
D=len(manifest['config'][0]['districts']);I=len(manifest['config'][0]['defaultPolicies'])
expected={'policies':S*2*P*P,'policies_best':S*P*P,'strategies':S*2*K*K,'actions':S*P*D*I*3,'secrets':S*168,'changes':S*(4*P+16*(P-1)),'ablation':S*21,'sensitivity':S*(165 if manifest.get('evaluationVersion')==2 else 125),'funding':S*36,'timing':S*122,'integrity':S,'strong_secrets':S*40,'policy_tradeoff':S*4,'saturation':S*P*D*I,'news':S*P*2}
if manifest.get('evaluationVersion')==2:expected['tactics']=S*28
for suite,count in expected.items():
 rows=json.loads((root/f'{suite}.json').read_text())['records']
 assert len(rows)==count,(suite,len(rows))
 for row in rows:
  r=row['result']; assert r['margin']==r['votes']['a']-r['votes']['b']
  assert all(x>=0 for x in r['votes'].values())
  for d in r['districts'].values():
   assert abs(sum(d['support'].values())+d['abstention']-1)<1e-10
   assert all(0<=p<=1 for p in [*d['support'].values(),d['abstention']])
  assert all(c['funds']>=0 for c in r['candidates'].values())
 if suite in ['policies','policies_best','strategies']:
  a,b=('sa','sb')if suite=='strategies'else('pa','pb')
  context=(lambda r:(r['scenario'],r['policy']))if suite=='strategies'else(lambda r:(r['scenario'],r['regime']))
  lookup={(*context(r),r[a],r[b]):r['result']['margin']for r in rows}
  for r in rows:
   assert r['result']['margin']==-lookup[(*context(r),r[b],r[a])]
   if r[a]==r[b]:assert r['result']['margin']==0
  assert len(lookup)==len(rows),f'Duplicate matrix records: {suite}'
for filename,digest in manifest['hashes'].items():assert hashlib.sha256(pathlib.Path(filename).read_bytes()).hexdigest()==digest,filename
assert hashlib.sha256(pathlib.Path(__file__).with_name('run.mjs').read_bytes()).hexdigest()==manifest['scriptHash']
print(f'PASS: {sum(expected.values())} saved results; {sum(expected.values())+S*4} final-suite executions; all support sums, margins, funds, mirror matches, matrix side swaps and source hashes verified.')
