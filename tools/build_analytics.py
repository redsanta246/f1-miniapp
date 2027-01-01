#!/usr/bin/env python3
"""Compact per-GP sporting index derived from the archived F1DB classifications."""
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
source = (ROOT / "archive-data.js").read_text(encoding="utf-8").strip()
archive = json.loads(source.split("=", 1)[1].removesuffix(";"))

def indexed(rows, kind, positions, timing=False):
    fields = archive["schemas"][kind]
    p, d, t = (fields.index(key) for key in ("positionText", "driverId", "constructorId"))
    result = []
    for row in rows:
        if str(row[p]) not in positions:
            continue
        item = [int(row[p]), row[d], row[t]]
        if timing:
            item.append(row[fields.index("time")])
        if item not in result:
            result.append(item)
    return result

events = {}
for year, rounds in sorted(archive["events"].items()):
    with gzip.open(ROOT / "archive" / (year + ".json.gz"), "rt", encoding="utf-8") as reader:
        season = json.load(reader)
    events[year] = {}
    for number in sorted(rounds, key=int):
        data = season["rounds"][number]
        events[year][number] = [
            indexed(data.get("race", []), "race", {"1", "2", "3"}),
            indexed(data.get("grid", []), "grid", {"1"}),
            indexed(data.get("fastest", []), "fastest", {"1"}, True),
        ]
(ROOT / "analytics-data.js").write_text("window.RC_ANALYTICS=" + json.dumps(events, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print("Analytics index:", sum(map(len, events.values())), "Grands Prix")
