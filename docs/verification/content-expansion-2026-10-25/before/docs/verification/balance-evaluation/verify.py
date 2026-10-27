import json, pathlib, hashlib
root=pathlib.Path(__file__).parent
expected={'policies':1944,'policies_best':972,'strategies':864,'actions':1944,'secrets':504,'changes':1032,'ablation':63,'sensitivity':375,'funding':108,'timing':366,'integrity':3,'strong_secrets':120,'policy_tradeoff':12,'saturation':648,'news':108}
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
manifest=json.loads((root/'manifest.json').read_text())
for filename,digest in manifest['hashes'].items():assert hashlib.sha256(pathlib.Path(filename).read_bytes()).hexdigest()==digest,filename
assert hashlib.sha256((root/'run.mjs').read_bytes()).hexdigest()==manifest['scriptHash']
print(f'PASS: {sum(expected.values())} saved results; {sum(expected.values())+12} final-suite executions; all support sums, margins, funds, mirror matches, matrix side swaps and source hashes verified.')
