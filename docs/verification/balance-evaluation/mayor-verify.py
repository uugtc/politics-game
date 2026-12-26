"""Check saved 2.0 comparisons, archived sources, and current calculation sources."""
import hashlib
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parents[3]
directory = pathlib.Path(sys.argv[1]).resolve()
manifest = json.loads((directory / "manifest.json").read_text())
rows = json.loads((directory / "summary.json").read_text())
assert manifest["rulesVersion"] == "2.0.0" and manifest["finishedAt"]
assert len(rows) == manifest["matches"] and len({r["label"] for r in rows}) == len(rows)
for name, expected in manifest["sourceHashes"].items():
    for source in (root / name, directory / "source" / name):
        assert hashlib.sha256(source.read_bytes()).hexdigest() == expected, str(source)
for row in rows:
    payload = json.loads((directory / f'{row["label"]}.json').read_text())
    assert payload["summary"] == row
    assert payload["config"]["rulesVersion"] == "2.0.0"
    assert len(payload["config"]["mayor"]["policies"]) == 27
    assert abs(sum(v["population"] for v in payload["config"]["mayor"]["residents"]) - 10000) < 1e-7
    assert row["result"]["reason"] == "vote"
    assert sum(row["result"]["votes"].values()) + row["result"]["abstention"] <= 10000
    assert all(r["funds"] >= 0 and r["debt"] >= 0 and 0 <= r["credibility"] <= 60 for r in row["resources"])
    for snapshot in payload["snapshots"]:
        assert 0 < snapshot["at"] <= 1200
        for d in snapshot["districts"]:
            assert abs(sum(d["support"].values()) + d["abstention"] - 1) < 1e-8
    options = row["options"]
    if options.get("counter"):
        assert any(c["exposed"] for c in row["cases"]), row["label"]
    if options.get("donations") is False or options.get("layout") == "idle":
        assert all(r["donations"] == 0 for r in row["resources"])
    if not options.get("feature"):
        assert row["result"]["votes"]["a"] == row["result"]["votes"]["b"]
print(json.dumps({"verified": len(rows), "sourceFiles": len(manifest["sourceHashes"]), "rulesVersion": "2.0.0"}))
