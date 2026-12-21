// The calculator code of the firm pages on breachless.dev.
"use strict";
function floors(p, x){
  var daily = null, maxf = null;
  if (p.daily) {
    var base = p.daily.basis === 'max_bal_eq' ? Math.max(x.sod, x.sodEq) : x.sod;
    daily = base - p.daily.pct / 100 * (p.daily.of === 'initial_balance' ? x.size : base);
  }
  if (p.max) {
    var m = p.max, a = m.pct / 100 * x.size;
    if (m.mode === 'trailing') maxf = Math.max(x.peak || 0, x.size) - a;
    else if (m.mode === 'trailing_cap') maxf = (m.payoutLock && x.paid) ? x.size : Math.min(Math.max(x.peak || 0, x.size) - a, x.size);
    else if (m.mode === 'step_lock') maxf = (x.peak && x.peak >= x.size * (1 + m.trig / 100) - 0.005) ? (m.newof === 'initial_balance' ? x.size : x.peak) * (1 - m.newpct / 100) : x.size - a;
    else maxf = x.size - a;
  }
  var floor = Math.max(daily === null ? -Infinity : daily, maxf === null ? -Infinity : maxf);
  return {daily: daily, max: maxf, floor: floor, binds: (daily !== null && (maxf === null || daily >= maxf)) ? 'daily' : 'max', room: x.eq - floor};
}
function futFloors(p, x){
  // x: size (label), start (starting balance), sod (balance at the start of the trading day), high (highest end-of-day balance,
  // or the highest balance with open profit for intraday trailing), eq (equity now), paid (a payout done), minis, micros
  var maxf = null, daily = null, m = p.max, d = p.daily;
  if (m && m.amt && m.amt[x.size] != null) {
    var a = m.amt[x.size], lock = (m.lock && typeof m.lock === 'object') ? m.lock[x.size] : m.lock;
    if (m.mode === 'static') maxf = x.start - a;
    else {
      maxf = Math.max(x.high, x.start) - a;
      if (lock !== null && lock !== undefined && (!m.lockAfterPayout || x.paid)) maxf = Math.min(maxf, x.start + lock);
      if (m.payoutLock && x.paid) maxf = x.start + (lock || 0);
    }
  }
  if (d && d.amt && d.amt[x.size] != null) daily = x.sod - d.amt[x.size];
  var floor = Math.max(daily === null ? -Infinity : daily, maxf === null ? -Infinity : maxf);
  var r = {max: maxf, daily: daily, floor: floor, room: x.eq - floor, binds: (daily !== null && (maxf === null || daily >= maxf)) ? 'daily' : 'max',
           soft: !!(d && d.soft)};
  if (p.contracts && p.contracts.max && p.contracts.max[x.size]) {
    var c = p.contracts.max[x.size], ratio = p.contracts.ratio || 10, lim = c.minis != null ? c.minis : c.micros / ratio;
    if (p.scaling && p.scaling[x.size]) {  // the step reached by the balance at the start of the day (below the first step: the first step)
      var steps = p.scaling[x.size], gain = x.sod - x.start;
      lim = Math.min(steps[0][1], lim);
      for (var i = 0; i < steps.length; i++) if (gain >= steps[i][0]) lim = Math.min(steps[i][1], c.minis != null ? c.minis : lim);
    }
    var used = (x.minis || 0) + (x.micros || 0) / ratio;
    r.contracts = {limit: lim, micros: c.micros != null ? Math.round(lim * ratio) : null, used: used, over: used > lim + 1e-9};
  }
  return r;
}
module.exports = { floors, futFloors };
