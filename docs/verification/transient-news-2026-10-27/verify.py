"""Validate current and archived source hashes, finite results, and matrix completeness."""
from pathlib import Path
import hashlib
import json
import math
root = Path(__file__).parent / "after"
manifest = json.loads((root/"manifest.json").read_text())
for name,digest in manifest["hashes"].items():
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==digest,name
    assert hashlib.sha256((root/"source"/name).read_bytes()).hexdigest()==digest,name
expected={"policy":300,"responses":72,"timing":36,"integrity":6}
for suite,count in expected.items():
    rows=json.loads((root/f"{suite}.json").read_text())
    assert len(rows)==count,(suite,len(rows))
    for row in rows:
        r=row["result"]
        assert r["margin"]==r["votes"]["a"]-r["votes"]["b"]
        assert all(v>=0 for v in r["votes"].values())
        assert all(c["funds"]>=0 and c["spent"]>=-1e-9 for c in r["candidates"].values())
        districts=[r["districts"],*[t["districts"] for t in r.get("trace",[])]]
        for group in districts:
            for d in group.values():
                fractions=[*d["support"].values(),d["abstention"]]
                assert all(math.isfinite(x) and 0<=x<=1 for x in fractions)
                assert abs(sum(fractions)-1)<1e-10
        if suite=="integrity":assert r["margin"]==0
policy=json.loads((root/"policy.json").read_text())
assert len({(r["scenario"],r["policy"],r["mode"]) for r in policy})==300
summary=json.loads((root/"summary.json").read_text())
assert summary["simulations"]==420
assert len(summary["responseDeltas"])==48
print("PASS: 420 simulations; matrix completeness, finite support, funds, symmetry and current/archived hashes")
