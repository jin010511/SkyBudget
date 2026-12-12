/* SkyBudget — flight energy & wind budget for small drones.
 * Plain ES5-compatible module: works in the browser (window.SkyBudget) and in Node (module.exports).
 * Units: distance m, speed m/s, energy Wh, power W, angle degrees (compass, wind = direction it blows FROM).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SkyBudget = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DEG = Math.PI / 180;

  function normAngle(a) {
    var x = a % 360;
    return x < 0 ? x + 360 : x;
  }

  // Positive = wind against the course (headwind), negative = tailwind.
  function headwindComponent(windSpeed, windFromDeg, courseDeg) {
    if (!(windSpeed >= 0)) throw new Error("windSpeed must be >= 0");
    return windSpeed * Math.cos((normAngle(windFromDeg) - normAngle(courseDeg)) * DEG);
  }

  function groundSpeed(cruiseSpeed, windSpeed, windFromDeg, courseDeg) {
    var gs = cruiseSpeed - headwindComponent(windSpeed, windFromDeg, courseDeg);
    return gs < 1 ? 1 : gs; // never divide by zero; 1 m/s is a floor, flagged by warnings
  }

  function leg(distanceM, cruiseSpeed, windSpeed, windFromDeg, courseDeg) {
    var hw = headwindComponent(windSpeed, windFromDeg, courseDeg);
    var gs = groundSpeed(cruiseSpeed, windSpeed, windFromDeg, courseDeg);
    return {
      distanceM: distanceM,
      headwind: hw,
      groundSpeed: gs,
      seconds: distanceM / gs,
      stalledByWind: gs <= 1 && distanceM > 0
    };
  }

  /** Full out-and-back budget for one wind setting. */
  function plan(input) {
    var i = normalize(input);
    var out = leg(i.outboundM, i.cruiseSpeed, i.windSpeed, i.windFromDeg, i.outboundCourseDeg);
    var back = leg(i.outboundM, i.cruiseSpeed, i.windSpeed, i.windFromDeg, normAngle(i.outboundCourseDeg + 180));

    var cruiseWh = (i.cruisePowerW * (out.seconds + back.seconds)) / 3600;
    var usedWh = i.overheadWh + cruiseWh;
    var availableWh = i.batteryWh * (1 - i.reservePct / 100);

    var warnings = [];
    if (out.stalledByWind) warnings.push({ code: "OUTBOUND_STALL", text: "Headwind on the way out leaves no usable ground speed — shorten the leg or wait for calmer air." });
    if (back.stalledByWind) warnings.push({ code: "RETURN_STALL", text: "The return leg has no usable ground speed. You would not get home." });
    if (usedWh > availableWh) warnings.push({ code: "RESERVE_BREACH", text: "The plan eats into your reserve: " + round1(usedWh - availableWh) + " Wh over the budget." });
    if (out.headwind > i.cruiseSpeed * 0.5) warnings.push({ code: "STRONG_HEADWIND", text: "Headwind is more than half your cruise speed — every minute out costs the return." });

    var verdict = usedWh > availableWh ? "NO-GO" : usedWh > availableWh * 0.85 ? "CAUTION" : "GO";
    if (warnings.some(function (w) { return w.code === "RETURN_STALL" || w.code === "OUTBOUND_STALL"; })) verdict = "NO-GO";

    return {
      outbound: out,
      inbound: back,
      totalSeconds: out.seconds + back.seconds,
      cruiseWh: cruiseWh,
      usedWh: usedWh,
      availableWh: availableWh,
      remainingWh: availableWh - usedWh,
      reservePct: i.reservePct,
      verdict: verdict,
      warnings: warnings,
      maxOutboundM: maxOutboundM(i),
      windLimitMs: windLimitMs(i),
      input: i
    };
  }

  /** Closed form: how far out you can fly and still come back inside the reserve. */
  function maxOutboundM(raw) {
    var i = normalize(raw);
    var budgetWh = i.batteryWh * (1 - i.reservePct / 100) - i.overheadWh;
    if (budgetWh <= 0) return 0;
    var courseBack = normAngle(i.outboundCourseDeg + 180);
    var hwOut = headwindComponent(i.windSpeed, i.windFromDeg, i.outboundCourseDeg);
    var hwBack = headwindComponent(i.windSpeed, i.windFromDeg, courseBack);
    var vOut = i.cruiseSpeed - hwOut;
    var vBack = i.cruiseSpeed - hwBack;
    if (vOut < 1 || vBack < 1) return 0;
    var seconds = (budgetWh * 3600) / i.cruisePowerW;
    return seconds / (1 / vOut + 1 / vBack);
  }

  /** Wind speed (m/s) at which the current distance exactly spends the budget. 0 when the distance is impossible in calm air. */
  function windLimitMs(raw) {
    var i = normalize(raw);
    if (maxOutboundM(withWind(i, 0)) < i.outboundM) return 0;
    var lo = 0, hi = i.cruiseSpeed * 2;
    if (maxOutboundM(withWind(i, hi)) >= i.outboundM) return Infinity;
    for (var n = 0; n < 60; n++) {
      var mid = (lo + hi) / 2;
      if (maxOutboundM(withWind(i, mid)) >= i.outboundM) lo = mid; else hi = mid;
    }
    return lo;
  }

  function withWind(i, wind) {
    var c = {};
    for (var k in i) c[k] = i[k];
    c.windSpeed = wind;
    return c;
  }

  function normalize(i) {
    var d = {
      cruiseSpeed: num(i.cruiseSpeed, 15),
      batteryWh: num(i.batteryWh, 90),
      cruisePowerW: num(i.cruisePowerW, 250),
      overheadWh: num(i.overheadWh, 3),
      reservePct: num(i.reservePct, 20),
      windSpeed: num(i.windSpeed, 5),
      windFromDeg: num(i.windFromDeg, 270),
      outboundCourseDeg: num(i.outboundCourseDeg, 90),
      outboundM: num(i.outboundM, 3000)
    };
    if (d.cruiseSpeed <= 0) throw new Error("cruiseSpeed must be > 0");
    if (d.cruisePowerW <= 0) throw new Error("cruisePowerW must be > 0");
    if (d.batteryWh <= 0) throw new Error("batteryWh must be > 0");
    if (d.reservePct < 0 || d.reservePct >= 100) throw new Error("reservePct must be in [0, 100)");
    if (d.outboundM < 0) throw new Error("outboundM must be >= 0");
    return d;
  }

  function num(v, fallback) {
    var n = typeof v === "string" ? parseFloat(v) : v;
    return typeof n === "number" && isFinite(n) ? n : fallback;
  }

  function round1(v) { return Math.round(v * 10) / 10; }

  function formatSummary(p) {
    var mm = function (s) { return Math.floor(s / 60) + "m " + Math.round(s % 60) + "s"; };
    return [
      "SkyBudget — " + p.verdict,
      "out " + p.input.outboundM + " m: ground speed " + round1(p.outbound.groundSpeed) + " m/s, " + mm(p.outbound.seconds),
      "back " + p.input.outboundM + " m: ground speed " + round1(p.inbound.groundSpeed) + " m/s, " + mm(p.inbound.seconds),
      "energy " + round1(p.usedWh) + " / " + round1(p.availableWh) + " Wh (reserve " + p.reservePct + "%)",
      "max outbound at this wind: " + Math.round(p.maxOutboundM) + " m",
      "wind limit at this distance: " + (p.windLimitMs === Infinity ? "no limit" : round1(p.windLimitMs) + " m/s")
    ].join("\n");
  }

  return {
    headwindComponent: headwindComponent,
    groundSpeed: groundSpeed,
    leg: leg,
    plan: plan,
    maxOutboundM: maxOutboundM,
    windLimitMs: windLimitMs,
    formatSummary: formatSummary,
    version: "1.0.0"
  };
});
