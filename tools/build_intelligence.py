#!/usr/bin/env python3
"""Reproducible per-constructor per-event index from the fixed F1DB archive."""
import gzip
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
meta = json.loads((ROOT / "archive-data.js").read_text(encoding="utf-8").strip().split("=",1)[1].removesuffix(";"))
schema = meta["schemas"]["race"]
p, d, t, g = [schema.index(k) for k in ("positionText","driverId","constructorId","gridPositionText")]
def pos(v):
    s = str(v)
    return int(s) if s.isdigit() and int(s)>0 else None
def minimum(vals):
    return min(vals, default=None)
teams = defaultdict(list)
for year, rounds in sorted(meta["events"].items(), key=lambda x:int(x[0])):
    data = json.loads(gzip.decompress((ROOT / "archive" / f"{year}.json.gz").read_bytes()))
    for rnd in sorted(rounds, key=int):
        groups = defaultdict(list)
        for row in data["rounds"][rnd].get("race", []):
            if row[t] in meta["teams"] and row[d]:
                groups[row[t]].append(row)
        for team, rows in groups.items():
            classified = {row[d]:[] for row in rows}
            for row in rows:
                if pos(row[p]) is not None:
                    classified[row[d]].append(pos(row[p]))
            positions = [v for group in classified.values() for v in group]
            grids = [pos(row[g]) for row in rows if pos(row[g]) is not None]
            teams[team].append([int(year),int(rnd),minimum(positions),sum(bool(v) for v in classified.values()),len(classified),minimum(grids)])
out = {k:teams[k] for k in sorted(teams)}
(ROOT / "intelligence-data.js").write_text("/* Derived from F1DB CC BY 4.0; [year, round, best finish, classified drivers, listed drivers, best grid]. */\nwindow.RC_INTEL_TEAMS="+json.dumps(out,separators=(",",":"),ensure_ascii=False)+";\n",encoding="utf-8")
print(f"{len(out)} constructors, {sum(map(len,out.values()))} event records")
