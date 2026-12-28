// The calculator code of the firm pages on breachless.dev.
"use strict";
function floors(p, x){
  var daily = null, maxf = null;
  if (p.daily) {
    var base = p.daily.basis === 'max_bal_eq' ? Math.max(x.sod, x.sodEq) : p.daily.alt === 'hcb24' ? Math.max(x.sod, x.hcb) : x.sod;
    daily = base - p.daily.pct / 100 * (p.daily.of === 'initial_balance' ? x.size : p.daily.of === 'lower_of_initial_and_base' ? Math.min(x.size, base) : base);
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
function floatCheck(f, size, rows, trade){
  // rows: [open loss now, loss at the stop, no stop (true/false)] for each open position
  var cap = f.pct / 100 * size, now = 0, stops = 0, extra = 0, miss = [], noStop = [];
  (rows || []).forEach(function(r, i){
    var o = r[0], s = r[1], ns = !!r[2], eo = (o === '' || o === null || o === undefined), es = (s === '' || s === null || s === undefined);
    if (eo && es && !ns) return;
    // an empty number is "missing", but what was entered still counts: a stop typed with no open loss is part of the
    // worst case in full, an open loss typed with no stop too
    var okO = !eo && isFinite(Number(o)), okS = !es && isFinite(Number(s)), ov = okO ? Math.abs(Number(o)) : 0, sv = okS ? Math.abs(Number(s)) : 0;
    if (!okO) miss.push('the open loss of position ' + (i + 1));
    if (ns) { now += ov; stops += ov; noStop.push(i + 1); return; }
    if (!okS) miss.push('the loss at the stop of position ' + (i + 1));
    now += ov; stops += Math.max(ov, sv); extra += okO ? Math.max(0, sv - ov) : sv;
  });
  var r = {cap: cap, now: now, stops: stops, extra: extra, room: cap - now, left: cap - stops, miss: miss, noStop: noStop,
           nowHit: now >= cap - 0.005, stopsHit: stops >= cap - 0.005};
  r.known = !miss.length && !noStop.length;
  if (trade !== undefined && trade !== null) { r.withTrade = stops + Math.abs(trade); r.fits = r.known && r.withTrade < cap - 0.005; }
  return r;
}
function floatWords(r, usd){
  // the two lines the buyer reads; state ok | warn | bad (ok only when the worst case is known and below the limit)
  var C = usd(r.cap), w = {now: 'Open loss now: ' + usd(r.now) + ' of ' + C + (r.nowHit ? ', limit reached' : ''), nostop: ''};
  if (r.stopsHit && !r.known) w.worst = 'If every stop is hit: at least ' + usd(r.stops) + ' of ' + C + ', limit reached';
  else if (r.miss.length) w.worst = "If every stop is hit: can't check, add " + r.miss.join(', ');
  else if (r.noStop.length) w.worst = "If every stop is hit: can't be worked out";
  else w.worst = 'If every stop is hit: ' + usd(r.stops) + ' of ' + C + (r.stopsHit ? ', limit reached' : ', ' + usd(r.left) + ' left');
  if (r.noStop.length) w.nostop = "No stop: the loss can go past the limit, it can't be worked out (position " + r.noStop.join(', ') + ').';
  w.state = (r.nowHit || r.stopsHit) ? 'bad' : r.known ? 'ok' : 'warn';
  return w;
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
  // softIfStart (TPT EOD): a pause only when the balance after hitting the daily floor is at or above the starting balance
  var softIf = !!(d && d.softIfStart), soft = !!(d && d.soft) && (!softIf || (daily !== null && daily >= x.start));
  var r = {max: maxf, daily: daily, floor: floor, room: x.eq - floor, binds: (daily !== null && (maxf === null || daily >= maxf)) ? 'daily' : 'max',
           soft: soft, softIf: softIf};
  if (p.contracts && p.contracts.max && p.contracts.max[x.size]) {
    var c = p.contracts.max[x.size], ratio = p.contracts.ratio || 10, lim = c.minis != null ? c.minis : c.micros / ratio;
    var microsOnly = c.minis == null;  // {"minis": null, "micros": N}: no minis at all, whatever N is
    if (p.scaling && p.scaling[x.size]) {  // the step reached by the balance at the start of the day (below the first step: the first step)
      var steps = p.scaling[x.size], gain = x.sod - x.start;
      lim = Math.min(steps[0][1], lim);
      for (var i = 0; i < steps.length; i++) if (gain >= steps[i][0]) lim = Math.min(steps[i][1], c.minis != null ? c.minis : lim);
    }
    var used = (x.minis || 0) + (x.micros || 0) / ratio;
    r.contracts = {limit: lim, micros: c.micros != null ? Math.round(lim * ratio) : null, used: used,
                   over: used > lim + 1e-9 || (microsOnly && (x.minis || 0) > 0), microsOnly: microsOnly};
  }
  return r;
}
function futUsd(v){ return (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US') }
function futWords(r, eq){
  // The words of a result: a soft daily floor is a pause for the day, never a breach; the max-loss floor
  // (and a hard daily floor) keeps the breach wording. state: ok | pause | breach (room at or below 0).
  if (r.floor === -Infinity) return {label: 'Room before a breach', room: null, state: 'ok', text: 'No loss limit on this stage.'};
  var pause = r.binds === 'daily' && r.soft, maxGone = r.max !== null && eq <= r.max;
  if (maxGone) pause = false;  // under the max-loss floor too: a breach, whatever the daily floor
  var state = r.room > 0 ? 'ok' : (pause ? 'pause' : 'breach');
  var room = r.room > 0 ? futUsd(r.room) : (state === 'pause' ? 'Paused for the day' : 'Breached');
  var parts = [];
  if (r.max !== null) parts.push('Max loss floor ' + futUsd(r.max));
  if (r.daily !== null) parts.push((parts.length ? 'daily ' : 'Daily ') + (r.soft ? 'pause at ' : 'floor ') + futUsd(r.daily)
                                   + (r.soft ? ' (soft: the account is not failed)' : ''));
  var text = pause
    ? 'Daily pause at equity ' + futUsd(r.daily) + (r.softIf
        ? ' (at or above the starting balance: trading stops for the day, the account is not failed; if the closing fills leave the balance below the starting balance, the account fails).'
        : ' (soft limit: trading stops for the day, the account is not failed).')
      + (r.max !== null ? ' Breach at equity ' + futUsd(r.max) + ': the max loss floor.' : '')
    : (r.binds === 'daily' && r.soft  // a binding soft floor under which the max floor is gone too: the max floor is the breach
       ? 'Breach at equity ' + futUsd(r.max) + ' — max loss. '
       : 'Breach at equity ' + futUsd(r.floor) + ' — ' + (r.binds === 'daily' ? 'daily loss' : 'max loss') + ' binds. ') + parts.join(', ') + '.'
      + (r.softIf && !r.soft && r.daily !== null ? ' The daily floor is below the starting balance: hitting it fails the account.' : '');
  return {label: pause ? 'Room before the daily pause' : 'Room before a breach', room: room, state: state, text: text};
}
function futPaidLabel(p){
  // the lock comes with a payout request at some firms (max_loss.lock.on: payout_request), with a paid payout at others
  return p.max && p.max.payoutRequest ? 'A payout has been requested' : 'A payout has been completed';
}
module.exports = { floors, floatCheck, floatWords, futFloors };
