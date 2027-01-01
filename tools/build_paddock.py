#!/usr/bin/env python3
"""Deterministic career and chassis index derived exclusively from the F1DB season archive."""
import collections
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
drivers, teams = collections.defaultdict(list), collections.defaultdict(list)
cars = collections.defaultdict(set)

for file in sorted((ROOT / "archive").glob("[0-9][0-9][0-9][0-9].json.gz")):
    year = int(file.name[:4])
    with gzip.open(file, "rt", encoding="utf-8") as source:
        season = json.load(source)
    for kind, target in (("drivers", drivers), ("teams", teams)):
        standing = {}
        for row in season.get("ds" if kind == "drivers" else "cs", []):
            # Historical constructor-engine combinations can share a constructor id.
            # Preserve the first (highest-ranked) official entry; never sum them.
            standing.setdefault(row[1], row)
        for key, stats in sorted(season[kind].items()):
            # Championship positions and points must come from the actual standings:
            # historical dropped scores, penalties and constructor scoring differ from race totals.
            official = standing.get(key)
            target[key].append([year, official[0] if official else None, *stats[1:4], official[2] if official else None])
    for team, names in season["cars"].items():
        for name in names:
            cars[(team, name)].add(year)

data = {
    "drivers": dict(sorted(drivers.items())),
    "teams": dict(sorted(teams.items())),
    "cars": [[team, name, sorted(years)] for (team, name), years in sorted(cars.items())],
}
(ROOT / "paddock-data.js").write_text("window.RC_PADDOCK=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print(f"Paddock: {len(drivers)} drivers, {len(teams)} constructors, {len(cars)} chassis entries")
