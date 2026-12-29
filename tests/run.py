"""Run each offline smoke test with a fresh interpreter."""

import os
import sys
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
env = {**os.environ, "PYTHONPATH": str(root)}
for test in sorted((root / "tests").glob("verify_*.py")):
    print(test.name, flush=True)
    subprocess.run([sys.executable, str(test)], cwd=root, env=env, check=True)
