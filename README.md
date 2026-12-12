# SkyBudget

Flight energy and wind budget for small drones. Out-and-back legs, real headwind
arithmetic, and the wind speed at which a plan stops working.

**Live: <https://jin010511.github.io/SkyBudget/>** — open `index.html` in a browser,
or clone the folder and open it offline. No build step, no network calls, no account.

## Why

Most pre-flight checks answer "is it legal to fly?" SkyBudget answers the other
question a pilot asks at the field: **if I go out now, do I still come home with
the reserve I promised myself?** Wind makes that hard, because the leg out and the
leg back are not the same flight. A 6 m/s headwind on the way out at 15 m/s cruise
turns a 200-second leg into 333 seconds, and the return leg does not pay it back
symmetrically.

## What it computes

| Quantity | How |
| --- | --- |
| headwind per leg | `wind · cos(windFrom − course)` |
| ground speed | `cruise − headwind`, floored at 1 m/s and flagged |
| energy | `cruisePower · time + takeoff/climb` |
| budget | `battery · (1 − reserve)` |
| max outbound distance | closed form `t / (1/v_out + 1/v_back)` |
| wind limit | bisection on wind speed until max outbound equals the planned leg |

Verdicts: `GO` under 85 % of the budget, `CAUTION` between 85 % and 100 %,
`NO-GO` past the budget or when wind leaves no usable ground speed.

## Tests

```sh
node tests/test.js            # Node
python3 tests/run_tests.py    # QuickJS, for machines without Node
```

18 cases: wind triangle, ground speed floor, leg timing, calm-air energy,
headwind/tailwind asymmetry, the closed-form distance against its own definition,
reserve breach and caution thresholds, stall handling, the wind limit root,
input validation, defaults, and the summary format.

## Limits

- Constant cruise power; real aircraft draw more in climb and wind gusts.
- Straight out-and-back only. Waypoint routes are not modelled yet.
- No live weather. Wind is what the pilot enters from the forecast or the field.
- Not a legal or airworthiness tool. It does not replace the operator's rules.

## Files

- `skybudget.js` — the model, environment-agnostic (browser global or CommonJS)
- `index.html` — the interface
- `tests/test.js`, `tests/run_tests.py` — the suite and its QuickJS runner

MIT licensed.
