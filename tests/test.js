/* SkyBudget test suite.
 * Node:    node tests/test.js
 * QuickJS: python3 tests/run_tests.py   (for machines without Node)
 * The suite carries its own tiny assert so it runs in either engine.
 */
var SB = (typeof SkyBudget !== "undefined") ? SkyBudget : require("../skybudget.js");

var assert = {
  ok: function (v, msg) { if (!v) throw new Error(msg || "expected a truthy value"); },
  strictEqual: function (a, b, msg) { if (a !== b) throw new Error((msg || "strictEqual") + ": " + a + " !== " + b); },
  deepStrictEqual: function (a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || "deepStrictEqual") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); },
  throws: function (fn, re) { var threw = false; try { fn(); } catch (e) { threw = true; if (re && !re.test(e.message)) throw new Error("wrong error: " + e.message); } if (!threw) throw new Error("expected a throw"); }
};

var passed = 0;
function ok(name, fn) {
  fn();
  passed++;
  console.log("  ok  " + name);
}
function close(a, b, eps) {
  eps = eps === undefined ? 1e-6 : eps;
  assert.ok(Math.abs(a - b) <= eps, a + " != " + b);
}

console.log("SkyBudget tests");

ok("wind from the course direction is a headwind", function () {
  close(SB.headwindComponent(5, 90, 90), 5);
  close(SB.headwindComponent(5, 91, 90), 5 * Math.cos(Math.PI / 180), 1e-9);
});

ok("wind from behind is negative", function () {
  close(SB.headwindComponent(5, 270, 90), -5);
  close(SB.headwindComponent(5, -90, 90), -5);
});

ok("crosswind has no along-track component", function () {
  close(SB.headwindComponent(5, 0, 90), 0);
  close(SB.headwindComponent(5, 180, 90), 0);
});

ok("ground speed subtracts the headwind", function () {
  close(SB.groundSpeed(15, 5, 90, 90), 10);
  close(SB.groundSpeed(15, 5, 270, 90), 20);
  assert.strictEqual(SB.groundSpeed(15, 40, 90, 90), 1, "never returns a non-positive speed");
});

ok("leg time is distance over ground speed", function () {
  var l = SB.leg(3000, 15, 5, 90, 90);
  close(l.groundSpeed, 10);
  close(l.seconds, 300);
  assert.strictEqual(l.stalledByWind, false);
});

ok("calm-air plan spends the expected energy", function () {
  var p = SB.plan({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, windFromDeg: 0, outboundCourseDeg: 90, outboundM: 3000 });
  close(p.availableWh, 72);
  close(p.totalSeconds, 400);
  close(p.cruiseWh, 250 * 400 / 3600, 1e-9);
  close(p.usedWh, 3 + 250 * 400 / 3600, 1e-9);
  close(p.remainingWh, 72 - p.usedWh, 1e-9);
  assert.strictEqual(p.verdict, "GO");
  assert.deepStrictEqual(p.warnings, []);
});

ok("a headwind out and tailwind back costs more than calm air", function () {
  var calm = SB.plan({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, outboundCourseDeg: 90, outboundM: 3000 });
  var windy = SB.plan({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 6, windFromDeg: 90, outboundCourseDeg: 90, outboundM: 3000 });
  assert.ok(windy.usedWh > calm.usedWh);
  close(windy.outbound.seconds, 3000 / 9);
  close(windy.inbound.seconds, 3000 / 21);
});

ok("max outbound distance matches the closed form in calm air", function () {
  var i = { cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, windFromDeg: 0, outboundCourseDeg: 90, outboundM: 3000 };
  var budget = 90 * 0.8 - 3;
  var expected = (budget * 3600 / 250) / (2 / 15);
  close(SB.maxOutboundM(i), expected, 1e-6);
  close(SB.maxOutboundM(i), 7452, 1);
});

ok("max outbound distance shrinks with a headwind on the way out", function () {
  var calm = SB.maxOutboundM({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, outboundCourseDeg: 90 });
  var windy = SB.maxOutboundM({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 6, windFromDeg: 90, outboundCourseDeg: 90 });
  assert.ok(windy < calm, windy + " should be under " + calm);
});

ok("max outbound with a tailwind out and headwind back is below calm air", function () {
  var calm = SB.maxOutboundM({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, outboundCourseDeg: 90 });
  var tailOut = SB.maxOutboundM({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 6, windFromDeg: 270, outboundCourseDeg: 90 });
  assert.ok(tailOut < calm, tailOut + " should be under " + calm);
});

ok("a plan past the reserve is NO-GO with a warning", function () {
  var p = SB.plan({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, outboundCourseDeg: 90, outboundM: 20000 });
  assert.strictEqual(p.verdict, "NO-GO");
  var hit = p.warnings.filter(function (w) { return w.code === "RESERVE_BREACH"; });
  assert.strictEqual(hit.length, 1);
});

ok("over 85% of the budget is CAUTION", function () {
  var p = SB.plan({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, outboundCourseDeg: 90, outboundM: 6700 });
  assert.strictEqual(p.verdict, "CAUTION");
  assert.ok(p.usedWh <= p.availableWh);
});

ok("wind stronger than the cruise speed is a stall, not a negative time", function () {
  var p = SB.plan({ cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 18, windFromDeg: 90, outboundCourseDeg: 90, outboundM: 3000 });
  assert.strictEqual(p.verdict, "NO-GO");
  var hit = p.warnings.filter(function (w) { return w.code === "OUTBOUND_STALL"; });
  assert.strictEqual(hit.length, 1);
  assert.ok(isFinite(p.outbound.seconds) && p.outbound.seconds > 0);
});

ok("the wind limit is the wind at which the distance just fits", function () {
  var i = { cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, windFromDeg: 90, outboundCourseDeg: 90, outboundM: 3000 };
  var limit = SB.windLimitMs(i);
  assert.ok(limit > 0 && limit < 15);
  var atLimit = { cruiseSpeed: i.cruiseSpeed, batteryWh: i.batteryWh, cruisePowerW: i.cruisePowerW, overheadWh: i.overheadWh, reservePct: i.reservePct, windSpeed: limit, windFromDeg: 90, outboundCourseDeg: 90, outboundM: 3000 };
  close(SB.maxOutboundM(atLimit), 3000, 1);
});

ok("a distance that does not fit in calm air has a wind limit of zero", function () {
  var i = { cruiseSpeed: 15, batteryWh: 90, cruisePowerW: 250, overheadWh: 3, reservePct: 20, windSpeed: 0, outboundCourseDeg: 90, outboundM: 10000 };
  assert.strictEqual(SB.windLimitMs(i), 0);
});

ok("inputs are validated", function () {
  assert.throws(function () { SB.plan({ cruiseSpeed: 0 }); }, /cruiseSpeed/);
  assert.throws(function () { SB.plan({ batteryWh: 0 }); }, /batteryWh/);
  assert.throws(function () { SB.plan({ reservePct: 100 }); }, /reservePct/);
});

ok("missing inputs fall back to defaults", function () {
  var p = SB.plan({});
  assert.strictEqual(p.input.cruiseSpeed, 15);
  assert.strictEqual(p.input.outboundM, 3000);
});

ok("summary is readable and carries the verdict", function () {
  var p = SB.plan({});
  var s = SB.formatSummary(p);
  assert.ok(s.indexOf("SkyBudget — " + p.verdict) === 0);
  assert.ok(s.indexOf("max outbound") >= 0);
});

console.log("\n" + passed + " tests passed");
