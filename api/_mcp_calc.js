// The calculator code of the firm pages on breachless.dev.
"use strict";
function floors(p, x){
  var daily = null, maxf = null;
  if (p.daily) {
    var base = p.daily.basis === 'max_bal_eq' ? Math.max(x.sod, x.sodEq) : p.daily.basis === 'trailing_peak' ? Math.max(x.hed, x.eq) : p.daily.alt === 'hcb24' ? Math.max(x.sod, x.hcb) : x.sod;
    daily = base - p.daily.pct / 100 * (p.daily.of === 'initial_balance' ? x.size : p.daily.of === 'lower_of_initial_and_base' ? Math.min(x.size, base) : base);
  }
  if (p.max) {
    var m = p.max, a = m.pct / 100 * x.size;
    if (m.mode === 'trailing') maxf = Math.max(x.peak || 0, x.size) - a;
    else if (m.mode === 'trailing_cap') maxf = (m.payoutLock && x.paid) ? x.size : (m.stricter ? Math.max(Math.min(Math.max(x.peak || 0, x.size) - a, x.size), Math.max(x.peak || 0, x.size) * (1 - m.pct / 100)) : Math.min(Math.max(x.peak || 0, x.size) - a, x.size));
    else if (m.mode === 'step_lock') maxf = (x.peak && x.peak >= x.size * (1 + m.trig / 100) - 0.005) ? (m.newof === 'initial_balance' ? x.size : x.peak) * (1 - m.newpct / 100) : x.size - a;
    else maxf = x.size - a;
  }
  var floor = Math.max(daily === null ? -Infinity : daily, maxf === null ? -Infinity : maxf);
  return {daily: daily, max: maxf, floor: floor, binds: (daily !== null && (maxf === null || daily >= maxf)) ? 'daily' : 'max', room: x.eq - floor};
}
function floatCheck(f, size, rows, trade, closed){
  // rows: [open loss now, loss at the stop, no stop (true/false)] for each open position; closed: the closed loss the limit also
  // counts (f.closed names it), empty = missing; f.at 'exceed': only going over the limit counts (the firm's words), else reaching it
  var cap = f.pct / 100 * size, now = 0, stops = 0, extra = 0, miss = [], noStop = [], used = 0;
  var hit = function(v){ return f.at === 'exceed' ? v > cap + 0.005 : v >= cap - 0.005; };
  if (f.closed) {
    if (closed === '' || closed === null || closed === undefined || !isFinite(Number(closed))) miss.push(f.closed.replace(' ($)', '').toLowerCase());
    else { now += Math.abs(Number(closed)); stops += Math.abs(Number(closed)); }
  }
  (rows || []).forEach(function(r, i){
    var o = r[0], s = r[1], ns = !!r[2], eo = (o === '' || o === null || o === undefined), es = (s === '' || s === null || s === undefined);
    if (eo && es && !ns) return;
    used++;
    // an empty number is "missing", but what was entered still counts: a stop typed with no open loss is part of the
    // worst case in full, an open loss typed with no stop too
    var okO = !eo && isFinite(Number(o)), okS = !es && isFinite(Number(s)), ov = okO ? Math.abs(Number(o)) : 0, sv = okS ? Math.abs(Number(s)) : 0;
    if (!okO) miss.push('the open loss of position ' + (i + 1));
    if (ns) { now += ov; stops += ov; noStop.push(i + 1); return; }
    if (!okS) miss.push('the loss at the stop of position ' + (i + 1));
    now += ov; stops += Math.max(ov, sv); extra += okO ? Math.max(0, sv - ov) : sv;
  });
  var r = {cap: cap, now: now, stops: stops, extra: extra, room: cap - now, left: cap - stops, miss: miss, noStop: noStop, used: used,
           at: f.at === 'exceed' ? 'exceed' : 'reach', nowHit: hit(now), stopsHit: hit(stops)};
  r.known = !miss.length && !noStop.length;
  r.word = r.at === 'exceed' ? 'going over it counts' : 'reaching it already counts';
  if (trade !== undefined && trade !== null) { r.withTrade = stops + Math.abs(trade); r.tradeHit = hit(r.withTrade); r.fits = r.known && !r.tradeHit; }
  return r;
}
function floatWords(r, usd){
  // the two lines the buyer reads; state ok | warn | bad (ok only when the worst case is known and below the limit)
  var C = usd(r.cap), R = r.at === 'exceed' ? ', over the limit' : ', limit reached';
  var w = {now: 'Open loss now: ' + usd(r.now) + ' of ' + C + (r.nowHit ? R : ''), nostop: '', none: r.used ? '' : 'Counted with no open positions.'};
  if (r.stopsHit && !r.known) w.worst = 'If every stop is hit: at least ' + usd(r.stops) + ' of ' + C + R;
  else if (r.miss.length) w.worst = "If every stop is hit: can't check, add " + r.miss.join(', ');
  else if (r.noStop.length) w.worst = "If every stop is hit: can't be worked out";
  else w.worst = 'If every stop is hit: ' + usd(r.stops) + ' of ' + C + (r.stopsHit ? R : ', ' + usd(r.left) + ' left');
  if (r.noStop.length) w.nostop = "No stop: the loss can go past the limit, it can't be worked out (position " + r.noStop.join(', ') + ').';
  w.state = (r.nowHit || r.stopsHit) ? 'bad' : r.known ? 'ok' : 'warn';
  return w;
}
function ruleChecks(p, x, L, g){
  // x: {size, eq, bal}; L: the new trade's loss at its stop with fees; g: {open, closed} on the same asset / symbol / trade idea, or null
  var u = function(v){ return '$' + Math.round(v).toLocaleString('en-US'); }, has = function(v){ return v !== undefined && v !== null && v !== '' && isFinite(Number(v)); };
  return (p.rc || []).map(function(c){
    var pct = c.bySize ? ((c.bySize.filter(function(b){ return b[0] === null || x.size <= b[0]; })[0]) || [])[1] : c.pct;
    var cap = NaN, miss = [], r = {c: c, miss: miss, state: ''};
    if (c.of === 'lower_bal_eq') { if (has(x.bal)) cap = Math.min(Number(x.bal), x.eq) * pct / 100; }
    else if (c.of !== 'balance' && c.of !== 'daily' && c.of !== 'drawdown' && isFinite(pct)) cap = x.size * pct / 100;
    var share = isFinite(pct) ? ' ' + pct + '%' + (c.of === 'lower_bal_eq' ? ' of the lower of balance and equity' : c.of === 'balance' ? ' of the balance' : '') : '';
    r.cap = cap;
    r.label = c.name + share + (isFinite(cap) ? ' (' + u(cap) + ')' : '') + (c.stage ? ', ' + c.stage : '');
    if (c.k === 'warn') { r.state = 'warn'; return r; }
    var over = function(v, cp){ return c.at === 'breach' ? v >= cp - 0.005 : v > cp + 0.005; };
    r.word = c.at === 'breach' ? 'reaching it already counts' : 'going over it counts';
    if (c.k === 'group_loss') {
      var unit = c.unit === 'symbol today' ? 'symbol' : c.unit, go = g && has(g.open), gc = !c.closed || (g && has(g.closed));
      var used = (go ? Math.abs(Number(g.open)) : 0) + (c.closed && g && has(g.closed) ? Math.abs(Number(g.closed)) : 0);
      r.unit = unit; r.v = used + L;
      if (over(r.v, cap)) { r.state = 'over'; r.atLeast = !(go && gc); return r; }
      if (c.later && r.v > x.size * c.later.pct / 100 + 0.005) r.may = c.later.text;
      if (!go) miss.push('the open loss on the ' + unit + ' of this trade');
      if (!gc) miss.push('the closed loss on that ' + unit + (c.unit === 'symbol today' ? ' today' : ''));
      r.state = miss.length ? 'miss' : 'ok'; return r;
    }
    r.v = L;
    if (!isFinite(cap)) {
      // the lower of balance and equity is at most the equity: over that bound is over the limit for sure
      if (c.of === 'lower_bal_eq' && over(L, x.eq * pct / 100)) { r.state = 'over'; r.atLeast = true; r.cap = x.eq * pct / 100; return r; }
      miss.push(c.of === 'lower_bal_eq' ? 'the balance now (closed trades only)' : 'the limit in dollars');
      r.state = 'miss'; return r;
    }
    r.state = over(L, cap) ? 'over' : 'ok'; return r;
  });
}
function ruleWhy(r, u){
  // one line for a rule the trade is over
  return r.c.k === 'group_loss'
    ? r.label + ': on the same ' + r.unit + ' the loss would be ' + (r.atLeast ? 'at least ' : '') + u(r.v) + ' at the stop; the limit is ' + u(r.cap) + ' and ' + r.word + '.'
    : r.label + ': this stop-out loses ' + u(r.v) + ' with fees; the limit is ' + (r.atLeast ? 'at most ' : '') + u(r.cap) + ' and ' + r.word + '.';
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
module.exports = { floors, floatCheck, floatWords, ruleChecks, ruleWhy, futFloors };
