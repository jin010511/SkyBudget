"""Run the SkyBudget JS test suite with QuickJS (for machines without Node).

    python3 tests/run_tests.py
"""
import pathlib
import sys

import quickjs

here = pathlib.Path(__file__).resolve().parent
root = here.parent

ctx = quickjs.Context()
ctx.add_callable("print", lambda s: print(s, flush=True))
ctx.eval("var console = { log: function (s) { print(String(s)); } };")
ctx.eval((root / "skybudget.js").read_text(encoding="utf-8"))
ctx.eval((here / "test.js").read_text(encoding="utf-8"))
print("quickjs run complete")
