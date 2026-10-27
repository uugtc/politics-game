"""Verify saved finite comparisons and their production-source provenance."""
import hashlib
import json
import math
from pathlib import Path

root = Path(__file__).parent / "after"
manifest = json.loads((root / "manifest.json").read_text())
for filename, digest in manifest["hashes"].items():
    assert hashlib.sha256(Path(filename).read_bytes()).hexdigest() == digest, filename
    assert hashlib.sha256((root / "source" / filename).read_bytes()).hexdigest() == digest, filename

expected = {"activity": 108, "secrets": 48, "news": 75, "cosmetic": 3}
count = 0
for suite, size in expected.items():
    rows = json.loads((root / f"{suite}.json").read_text())
    assert len(rows) == size, (suite, len(rows))
    count += len(rows) * 2
    if suite == "cosmetic":
        assert all(row["identical"] for row in rows)
        continue
    for row in rows:
        for side in ["without", "with"]:
            result = row[side]
            assert result["margin"] == result["votes"]["a"] - result["votes"]["b"]
            assert all(v >= 0 for v in result["votes"].values())
            assert all(c["funds"] >= 0 for c in result["candidates"].values())
            for trace in result.get("trace", []):
                for district in trace["districts"].values():
                    fractions = [*district["support"].values(), district["abstention"]]
                    assert all(math.isfinite(v) and 0 <= v <= 1 for v in fractions)
                    assert abs(sum(fractions) - 1) < 1e-10
        assert row["marginChange"] == row["with"]["margin"] - row["without"]["margin"]
        if suite == "activity":
            assert row["with"]["candidates"]["a"]["funds"] == row["without"]["candidates"]["a"]["funds"]
            if row["credibility"] == 60:
                assert row["with"] == row["without"]
assert count == 468
print("PASS: 468 finite simulations, saved invariants, and current/archived source hashes")
