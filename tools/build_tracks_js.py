#!/usr/bin/env python3
"""Generate apps/02-f1/tracks.js from apps/02-f1/tracks.json.

Writes `window.TRACKS = {...};` so index.html can load track outlines via
`<script src="tracks.js"></script>` even when opened locally over `file://`.
"""

import argparse
import json
import os
import sys
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = APP_DIR / "tracks.json"
DEFAULT_OUTPUT = APP_DIR / "tracks.js"


def build_tracks_js(input_path: Path, output_path: Path) -> int:
    if not input_path.exists():
        print(f"ERROR: Input file not found: {input_path}", file=sys.stderr)
        return 1

    with open(input_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    if not isinstance(data, dict):
        print("ERROR: tracks.json must contain a JSON object at top level.", file=sys.stderr)
        return 1

    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # Escape </script> defensively in case any string ever contains it
    payload = payload.replace("</", "<\\/")

    js_content = (
        "// Auto-generated from tracks.json by tools/build_tracks_js.py. Do not edit manually.\n"
        f"window.TRACKS = {payload};\n"
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_suffix(".js.tmp")
    with open(tmp_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(js_content)
    os.replace(tmp_path, output_path)

    size_kb = output_path.stat().st_size / 1024.0
    print(f"Generated {output_path} ({len(data)} tracks, {size_kb:.2f} KB)")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Build tracks.js from tracks.json")
    parser.add_argument(
        "-i",
        "--input",
        type=Path,
        default=DEFAULT_INPUT,
        help=f"Path to tracks.json (default: {DEFAULT_INPUT})",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"Path to tracks.js (default: {DEFAULT_OUTPUT})",
    )
    args = parser.parse_args()
    return build_tracks_js(args.input, args.output)


if __name__ == "__main__":
    raise SystemExit(main())
