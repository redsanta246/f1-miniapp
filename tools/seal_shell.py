"""Run after editing the shell. Bump its version for each release and run with --check in CI."""
import base64
import hashlib
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
path = root / 'sw.js'
src = path.read_text()
assets = re.findall(r'"([^"]+)"', src.split("const manifest=[")[1].split("];")[0])
lines = []
for url in assets:
    raw = (root / url.split("?")[0]).read_bytes()
    digest = base64.b64encode(hashlib.sha256(raw).digest()).decode()
    lines.append(f' [new URL("{url}",base).href,"sha256-{digest}"]')
start = src.index('const integrity=new Map([')
end = src.index('const urls=')
sealed = src[:start] + 'const integrity=new Map([\n' + ',\n'.join(lines) + '\n]);\n' + src[end:]
if '--check' in sys.argv:
    if src != sealed:
        sys.exit("Stale shell integrity. Run python tools/seal_shell.py")
else:
    path.write_text(sealed)
