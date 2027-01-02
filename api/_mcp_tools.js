// Tools of the Breachless MCP server (api/mcp.mjs): plain functions over api/_data/mcp.json (https://breachless.dev/mcp-data.json).
// Read-only, no outside calls, nothing logged. Every answer carries the firm page link and the final-word line; firm quotes are
// fields of their own (firm_quote), marked as data.
"use strict";
const path = require("path");
const fs = require("fs");
const calc = require("./_mcp_calc.js");

let DATA = null;
function data() {
  if (!DATA) DATA = JSON.parse(fs.readFileSync(path.join(__dirname, "_data", "mcp.json"), "utf8"));
  return DATA;
}

const MAX_CHARS = 60000;  // the text copy doubles it; Claude takes about 150,000 characters per tool result
const MAX_CHANGES = 50;

class ToolError extends Error {}

const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

function findFirm(q) {
  const F = data().firms, n = norm(q);
  if (!n) throw new ToolError("Give a firm name, e.g. FTMO or Topstep. list_firms gives every firm.");
  if (F[q]) return F[q];
  const all = Object.values(F);
  const hit = all.find(f => norm(f.firm) === n || norm(f.name) === n)
    || all.find(f => norm(f.name).startsWith(n) || norm(f.firm).startsWith(n))
    || all.find(f => n.length >= 4 && (norm(f.name).includes(n) || n.includes(norm(f.name))));
  if (!hit) throw new ToolError(`No firm "${String(q).slice(0, 60)}" on breachless.dev. list_firms gives the ${all.length} firms.`);
  return hit;
}

function findPlans(f, q) {
  if (q === undefined || q === null || q === "") return f.plans;
  const n = norm(q);
  let hit = f.plans.filter(p => norm(p.id) === n || norm(p.name) === n);
  if (!hit.length) hit = f.plans.filter(p => norm(p.name).includes(n) || norm(p.id).includes(n));
  if (!hit.length) throw new ToolError(`${f.name} has no plan "${String(q).slice(0, 60)}". Plans: ${f.plans.map(p => `${p.name} (${p.id}${p.sold ? "" : ", no longer sold"})`).join("; ")}.`);
  return hit;
}

function base(f) {
  const o = { firm: f.firm, name: f.name, page: f.page, rules_file: f.md, checked: f.checked };
  if (f.older_accounts) o.older_accounts = f.older_accounts;  // older accounts with other rules: the firm's own pages
  return o;
}

function finish(o) {
  o.final_word = data().final_word;
  return o;
}

// The next day start (UTC) from the dated segments of the build (the site's own time rules).
function nextStart(utc, now) {
  if (!utc || !utc.segments) return null;
  const t0 = now.getTime();
  for (let k = -1; k < 10; k++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + k));
    const iso = d.toISOString().slice(0, 10);
    if (utc.days && utc.days.length && utc.days.indexOf(d.getUTCDay()) < 0) continue;
    let mins = null;
    for (const [from, m] of utc.segments) if (from <= iso) mins = m;
    if (mins === null) continue;
    const t = d.getTime() + mins * 60000;
    if (t > t0) return new Date(t).toISOString().replace(":00.000Z", "Z");
  }
  return null;
}

function withNext(ds, now) {
  if (!ds) return ds;
  const o = Object.assign({}, ds);
  if (o.utc && o.utc.segments) {
    const u = Object.assign({}, o.utc);
    delete u.segments;
    u.next = nextStart(o.utc, now);
    o.utc = u;
  }
  return o;
}

function topicRules(f, plans, topic, now) {
  const T = topic ? data().topics[topic] : null;
  if (topic && !T) throw new ToolError(`Unknown topic "${String(topic).slice(0, 40)}". Topics: ${Object.keys(data().topics).join(", ")}.`);
  const out = {};
  const futPlans = plans.some(p => p.line === "futures"), cfdPlans = plans.some(p => p.line === "cfd");
  if (!T || T.reset) {
    if (f.day_start && cfdPlans) out.day_start = withNext(f.day_start, now);
    if (f.futures && futPlans) {
      if (f.futures.day_start) out.futures_trading_day_starts = withNext(f.futures.day_start, now);
      if (f.futures.flat_by) out.futures_positions_closed_by = withNext(f.futures.flat_by, now);
    }
  }
  out.plans = plans.map(p => {
    const q = { id: p.id, name: p.name, line: p.line };
    if (!p.sold) q.sold = false;
    if (p.sizes) q.sizes = p.sizes;
    if (!T || T.reset) { if (p.day_start) q.day_start = withNext(p.day_start, now); }
    if (!T || T.plan) q.rules = p.rules.filter(r => !T || T.plan.includes(r.rule));
    if (p.cohorts && (!T || (T.plan || []).some(k => p.cohorts.some(c => c.rules[k] !== undefined)))) q.cohorts = p.cohorts;
    return q;
  }).filter(q => !T || (q.rules && q.rules.length) || q.day_start || T.reset || T.firm);
  if (!T || T.firm) {
    const pick = rs => rs.filter(r => !T || T.firm.includes(r.rule));
    if (cfdPlans || !f.futures) out.firm_rules = pick(f.firm_rules);
    if (f.futures && futPlans) out.futures_firm_rules = pick(f.futures.firm_rules);
    for (const k of ["firm_rules", "futures_firm_rules"]) if (out[k] && !out[k].length) {
      out[k] = [{ rule: (T && T.firm[0]) || "", status: "not_stated", value: `No sentence about this on the ${f.name} pages we checked.` }];
    }
  }
  if (!T || T.plan) for (const q of out.plans) if (q.rules && !q.rules.length && T) {
    q.rules = [{ rule: T.plan[0], status: "not_stated", value: `No sentence about this on the ${f.name} pages we checked.` }];
  }
  if (!T || T.pricing) {
    out.instrument_pricing = f.instrument_pricing;
    out.other_instruments_pricing = f.other_instruments_pricing;
    out.pricing_note = "Where the firm says its price comes from for gold (instrument_pricing) and for silver, WTI, Brent, the S&P 500 and the Nasdaq 100 (other_instruments_pricing), in its own words. named_as symbol_only: the firm shows only a symbol, never read as a type; etf: an ETF, not the index. Tokenized assets and perpetual contracts can trade above or below the market they track; levels, stops and targets follow the firm's own price feed. All firms: https://breachless.dev/prop-firm-price-sources (gold: https://breachless.dev/gold-price-sources)";
  }
  if (!T || topic === "hedging") out.hedging_across_accounts_or_firms = `To check a hedge across accounts or firms, use ${data().hedge_check}. This server gives the firm's own rule only.`;
  if (T && (T.reset || T.pricing)) delete out.plans;
  return out;
}

function size(o) {
  return JSON.stringify(o).length;
}

function getRules(args, now = new Date()) {
  const f = findFirm(args.firm);
  const plans = findPlans(f, args.plan);
  const o = Object.assign(base(f), { topic: args.topic || "all" }, topicRules(f, plans, args.topic, now));
  if (size(o) > MAX_CHARS) {
    return finish(Object.assign(base(f), {
      too_long: `All rules of every ${f.name} plan are too long for one answer. Ask for one plan or one topic.`,
      plans: f.plans.map(p => Object.assign({ id: p.id, name: p.name, line: p.line }, p.sold ? {} : { sold: false })),
      sold_meaning: "sold: false = the firm no longer sells this plan to new buyers; the rules are for accounts bought earlier.", topics: Object.keys(data().topics),
    }));
  }
  return finish(o);
}

function listFirms(args) {
  const F = Object.values(data().firms);
  const m = args.market, b = args.bots;
  const out = F.filter(f => (!m || f.markets.includes(m)) && (!b || f.bots === b))
    .map(f => ({ firm: f.firm, name: f.name, page: f.page, rules_file: f.md, markets: f.markets, bots: f.bots, checked: f.checked }));
  return finish({ count: out.length, filters: { market: m || "any", bots: b || "any" },
    bots_meaning: "allowed / banned / not_stated: the firm's own rule on bots and EAs, as in the breachless.dev/compare filter. get_rules with topic bots gives the wording and limits.",
    firms: out });
}

function compareFirms(args, now = new Date()) {
  const names = Array.isArray(args.firms) ? args.firms : [];
  if (names.length < 2 || names.length > 3) throw new ToolError("Give 2 or 3 firms.");
  const firms = names.map(findFirm);
  const out = firms.map(f => {
    const o = Object.assign(base(f), topicRules(f, f.plans, args.topic, now));
    return o;
  });
  const res = { topic: args.topic, firms: out };
  if (size(res) > MAX_CHARS) throw new ToolError("The answer is too long. Use get_rules with one firm and one plan.");
  return finish(res);
}

function ruleChanges(args) {
  const since = String(args.since || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new ToolError("since: a date as YYYY-MM-DD.");
  const fs_ = args.firm ? [findFirm(args.firm)] : Object.values(data().firms);
  let all = [];
  for (const f of fs_) for (const h of f.history) if (h.date >= since) all.push(Object.assign({ name: f.name, page: f.page }, h));
  all.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const total = all.length;
  all = all.slice(0, MAX_CHANGES);
  return finish({ since, firm: args.firm ? fs_[0].firm : "all", total, shown: all.length,
    kinds: "rule = the firm changed the rule; clarification = a page now says it differently, the rule did not change.",
    changes: all });
}

const usd = v => (v < 0 ? "-$" : "$") + Math.abs(Math.round(v)).toLocaleString("en-US");
const num = v => (v === undefined || v === null || v === "" ? NaN : Number(v));

function roomBeforeBreach(args, now = new Date()) {
  const f = findFirm(args.firm);
  const C = f.calc || {};
  const want = norm(args.plan);
  let cfd = (C.cfd || []).filter(p => norm(p.id) === want || norm(p.plan) === want || norm(p.name) === want || norm(p.label).startsWith(want) || norm(p.name).includes(want));
  // A plan whose limits differ by stage has one entry per stage (same "plan"): the stage picks it.
  const staged = cfd.filter(p => p.phases);
  if (staged.length > 1 && !cfd.some(p => norm(p.id) === want) && staged.every(p => p.plan === staged[0].plan) && staged.length === cfd.length) {
    const st = norm(args.stage);
    // "phase_2_and_funded" style keys: each part counts ("funded", "stage_2")
    const pick = st ? staged.filter(p => p.phases.some(k => norm(k) === st || k.split("_and_").some(x => norm(x) === st))) : [];
    if (pick.length !== 1) throw new ToolError(`This plan has different limits by stage. Give stage, or use one of: ${staged.map(p => `${p.id} (${p.label})`).join("; ")}.`);
    cfd = pick;
  }
  let fut = (C.futures || []).filter(p => norm(p.plan) === want || norm(p.id) === want || norm(p.label).includes(want)
    || norm((f.plans.find(q => q.id === p.plan) || {}).name).includes(want));
  const choices = (C.cfd || []).map(p => p.id).concat((C.futures || []).map(p => p.id));
  if (!want || (!cfd.length && !fut.length)) throw new ToolError(`Name the plan. ${f.name} calculator plans: ${choices.join(", ")}.`);
  const res = Object.assign(base(f), { calculator: f.page + "#calculator" });
  if (cfd.length) {
    if (cfd.length > 1 && !cfd.some(p => norm(p.id) === want)) throw new ToolError(`More than one plan matches. Use one of: ${cfd.map(p => p.id).join(", ")}.`);
    const p = cfd.find(q => norm(q.id) === want) || cfd[0];
    if (p.page_only) {
      return finish(Object.assign(res, { plan: p.id, plan_label: p.label,
        use_page_calculator: `Use the calculator on ${f.page}#calculator: ${p.page_only}.` }));
    }
    const x = { size: num(args.size), sod: num(args.start_of_day_balance), sodEq: num(args.start_of_day_equity), hed: num(args.highest_equity_today), eq: num(args.equity),
      peak: num(args.highest_balance), paid: !!(p.max && p.max.payoutLock && args.payout_done) };
    if (!isFinite(x.size) || x.size <= 0) throw new ToolError("size: the account size in dollars, e.g. 100000.");
    if (!isFinite(x.eq)) throw new ToolError("equity: the equity now, in dollars.");
    // The daily base decides which day-start value is needed: equity at the day start -> start_of_day_equity,
    // never the balance in its place; the higher of the two -> both; a value left out never stands in for another (no room shown).
    const db = p.daily ? p.daily.basis : null;
    const needEq = db === "sod_equity" || db === "max_bal_eq", needBal = !!p.daily && db !== "sod_equity";
    if (needEq && !isFinite(x.sodEq)) throw new ToolError(db === "sod_equity"
      ? "start_of_day_equity is needed: this plan's daily limit is measured from the equity at the last day start (open positions included), not from the balance. No room is shown without it."
      : "start_of_day_equity is needed as well as start_of_day_balance: this plan's daily limit is measured from the higher of the two at the last day start. No room is shown without it.");
    if (db === "trailing_peak" && !isFinite(x.hed)) throw new ToolError("highest_equity_today is needed: this plan's daily floor follows the highest equity of the day (open positions included), measured from the day start. No room is shown without it.");
    if (needBal && db !== "trailing_peak" && !isFinite(x.sod)) throw new ToolError("start_of_day_balance: the balance at the last day start.");
    if (!isFinite(x.peak)) x.peak = 0;
    // the page's floors() reads the day-start value from sod (its field is labelled "Equity at ..." for equity-based plans)
    const xc = Object.assign({}, x);
    if (db === "sod_equity") xc.sod = x.sodEq;
    if (!isFinite(xc.sodEq)) xc.sodEq = xc.sod;
    const r = calc.floors(p, xc);
    Object.assign(res, { plan: p.id, plan_label: p.label, inputs: x,
      daily_floor: r.daily, max_loss_floor: r.max, breach_at_equity: r.floor, binds: r.binds === "daily" ? "daily loss" : "max loss",
      room: r.room, breached: r.room <= 0,
      summary: (r.room > 0 ? `Room before breach: ${usd(r.room)}. ` : "Breached. ")
        + `Breach at equity ${usd(r.floor)}; the ${r.binds === "daily" ? "daily loss" : "max loss"} floor binds.`
        + (r.daily !== null ? ` Daily floor ${usd(r.daily)}.` : " No daily limit.") + (r.max !== null ? ` Max loss floor ${usd(r.max)}.` : "") });
    if (p.note) res.plan_note = p.note;
    if (p.stage_note) res.stage_note = p.stage_note;
    if (p.float) res.open_loss_limit = `${p.float.name}${p.float.funded ? " (funded account)" : ""}: limit on the open loss of all positions together ${usd(p.float.pct / 100 * x.size)} (${p.float.pct}% of the starting balance)${p.float.at === "exceed" ? "; going over it counts" : "; reaching it already counts"}. ${p.float.warn}`.trim();
    // Open-loss limit measured per position: the page's floatCheck and floatWords on the same rows (two lines: now, and if every stop is hit).
    const rows = Array.isArray(args.open_positions) ? args.open_positions.map(o => [o ? o.open_loss : undefined, o ? o.loss_at_stop : undefined, !!(o && o.no_stop)]) : [];
    const fClosed = args.closed_loss_in_limit;
    const fc = p.float ? calc.floatCheck(p.float, x.size, rows, null, fClosed) : null;
    if (fc) {
      const w = calc.floatWords(fc, usd);
      res.open_loss_check = `${p.float.name}: ${w.now}. ${w.worst}.` + (w.nostop ? " " + w.nostop : "") + (w.none ? " " + w.none : "");
      res.open_loss_state = w.state === "ok" ? "below_limit" : w.state === "bad" ? "limit_reached" : "cant_check";
    }
    if (args.next_trade_loss !== undefined) {
      const L = Math.abs(num(args.next_trade_loss));
      if (!isFinite(L)) throw new ToolError("next_trade_loss: the new trade's loss at its stop, fees included, in dollars.");
      // room for the new trade: the room now minus what the open positions still lose before their stops (the page does the same)
      const extra = fc ? fc.extra : 0, room = r.room - extra, aft = extra > 0 ? " once the open positions reach their stops" : "";
      // every limit of the plan: a limit the trade is over -> doesnt_fit; a limit not checked -> cant_check, never fits
      const bad = [], unk = [], notes = [], may = [];
      let v, why;
      if (r.room <= 0) { v = "breached"; why = "There is no room left for a new trade."; }
      else {
        if (room <= 0) bad.push(`If the open positions reach their stops, ${usd(extra)} more is lost and no room is left for a new trade.`);
        else if (L > room * 0.999) bad.push(`Stop-out costs ${usd(L)}, more than the ${usd(room)} left${aft}.`);
        if (fc) {
          const ft = calc.floatCheck(p.float, x.size, rows, L, fClosed), lim = `${p.float.name} ${p.float.pct}% (${usd(fc.cap)})${p.float.funded ? ", funded account" : ""}`;
          if (fc.stopsHit) bad.push(`${lim}: if every open position reaches its stop, the open loss is ${fc.known ? "" : "at least "}${usd(fc.stops)}; the limit is ${usd(fc.cap)} and ${fc.word}.`);
          else if (ft.tradeHit) bad.push(`${lim}: with this trade, if every open position reaches its stop, the open loss is ${fc.known ? "" : "at least "}${usd(ft.withTrade)}; the limit is ${usd(fc.cap)} and ${fc.word}.`);
          else if (fc.noStop.length) unk.push({ label: lim, miss: [`a stop on position ${fc.noStop.join(", ")} (no stop: the loss can go past the limit, it can't be worked out)`] });
          else if (fc.miss.length) unk.push({ label: lim, miss: fc.miss });
          if (!rows.length && !unk.length) notes.push(`${p.float.name}: counted with no open positions.`);
        }
        if (p.exp) {  // QT Funded exposure: open risk of every position (the larger of open loss and loss at the stop), today's closed loss where it counts
          const e = p.exp, ec = calc.floatCheck({ pct: e.pct }, x.size, rows), miss = ec.miss.slice(), lim = `${e.name} ${usd(ec.cap)}`;
          let closed = 0;
          if (e.closed) { const b = num(args.balance); if (!isFinite(b)) miss.push("the balance now (closed trades only)"); else closed = Math.max(0, (db === "max_bal_eq" ? Math.max(xc.sod, xc.sodEq) : xc.sod) - b); }
          const used = closed + ec.stops, some = miss.length || ec.noStop.length ? "at least " : "";
          res.exposure_check = `${e.name}: limit ${usd(ec.cap)} (${e.share}% of the daily limit); ${e.what}. Used ${some}${usd(used)}.` + (rows.length ? "" : " Counted with no open positions.");
          if (used >= ec.cap - 0.005) bad.push(`${lim}: open risk ${some}${usd(used)} already; reaching the limit already breaks the rule.`);
          else if (used + L >= ec.cap - 0.005) bad.push(`${lim}: open risk with this trade ${some}${usd(used + L)}; reaching the limit already breaks the rule.`);
          else if (ec.noStop.length) unk.push({ label: lim, miss: [`a stop on position ${ec.noStop.join(", ")} (no stop: the loss can go past the limit, it can't be worked out)`] });
          else if (miss.length) unk.push({ label: lim, miss });
        }
        const g = { open: args.same_group_open_loss, closed: args.same_group_closed_loss };
        calc.ruleChecks(p, { size: x.size, eq: x.eq, bal: num(args.balance) }, L, g).forEach(c => {
          if (c.state === "over") bad.push(calc.ruleWhy(c, usd));
          else if (c.state === "miss") unk.push({ label: c.label, miss: c.miss });
          else if (c.state === "warn") notes.push(`Firm rule, not worked out here: ${c.label}.`);
          if (c.may) may.push(c.may);  // a lower limit this account may have (OneFunded: 1% after earlier breaches)
        });
        const dm = room > 0 && L <= room * 0.999;
        if (bad.length) { v = "doesnt_fit"; why = bad.join(" ") + (dm ? ` Daily and max loss: the stop-out costs ${usd(L)}; the room is ${usd(room)}${aft}.` : ""); }
        else if (unk.length) { v = "cant_check"; why = `Fits the daily and max loss (stop-out ${usd(L)}; room ${usd(room)}${aft}). Not checked: ${unk.map(u => u.label).join("; ")}. Missing: ${[].concat(...unk.map(u => u.miss)).join(", ")}.`; }
        // a lower limit the account may have: never "fits", an agent may read the verdict alone
        else if (may.length) { v = "cant_check"; why = `Daily and max loss: the stop-out costs ${usd(L)}; the room is ${usd(room)}${aft}.`; }
        else { v = "fits"; why = `Stop-out costs ${usd(L)}; the room is ${usd(room)}${aft}.`; }
        if (may.length && !bad.length) why += " " + may.join(" ");
        if (notes.length) why += " " + notes.join(" ");
      }
      res.next_trade = { verdict: v, why };
    }
    if (db === "sod_equity") res.daily_basis = "Daily limit measured from start_of_day_equity (the equity at the last day start).";
    if (db === "max_bal_eq") res.daily_basis = "Daily limit measured from the higher of start_of_day_balance and start_of_day_equity.";
    if (db === "sod_balance" || db === "balance") res.daily_basis = "Daily limit measured from start_of_day_balance.";
    if (db === "trailing_peak") res.daily_basis = "Daily floor measured from the highest equity of the day (highest_equity_today, or the equity now when higher).";
    if (p.max && p.max.mode === "step_lock") res.highest_balance_meaning = `The ${p.max.trigon === "balance" ? "balance" : "equity"} when it first reached +${p.max.trig}% (leave it out if not yet).`;
    if (f.day_start) res.next_day_start = withNext(f.day_start, now).utc;
    const own = f.plans.find(q => p.id === q.id || p.id.startsWith(q.id + "_"));
    if (own && own.day_start) res.next_day_start = withNext(own.day_start, now).utc;
  } else {
    let p = fut.find(q => norm(q.id) === want);
    // an older group of accounts with its own max loss (FTMO Futures Growth): its entries only when cohort names it;
    // without cohort the current rules, with a line that the group has other amounts
    const coh = norm(args.cohort);
    if (!p) {
      const groups = fut.filter(q => q.cohort);
      if (coh && !groups.some(q => norm(q.cohort) === coh)) {
        throw new ToolError(groups.length ? `cohort: one of ${[...new Set(groups.map(q => q.cohort))].join(", ")}, or leave it out for the current rules.` : "cohort: this plan has no older group of accounts with other limits; leave it out.");
      }
      fut = fut.filter(q => coh ? norm(q.cohort) === coh : !q.cohort);
    }
    if (!p) {
      const st = norm(args.stage);
      const cand = fut.filter(q => !st || norm(q.id) === st || norm(q.id.split("__")[1]).includes(st) || norm(q.label).includes(st));
      if (cand.length !== 1) throw new ToolError(`Name the stage too: stage is one of ${fut.map(q => `${q.id.split("__")[1]} (${q.label})`).join("; ")}.`);
      p = cand[0];
    }
    const sizes = p.sizes;
    let key = Object.keys(sizes).find(k => norm(k) === norm(args.size)) || Object.keys(sizes).find(k => sizes[k] === num(args.size));
    if (!key) throw new ToolError(`size: one of ${Object.keys(sizes).join(", ")}.`);
    const start = p.start && p.start[key] != null ? p.start[key] : sizes[key];
    const x = { size: key, start, sod: num(args.start_of_day_balance), high: num(args.highest_balance), eq: num(args.equity),
      paid: !!args.payout_done, minis: num(args.minis) || 0, micros: num(args.micros) || 0 };
    if (!isFinite(x.eq) || !isFinite(x.sod)) throw new ToolError("equity and start_of_day_balance (the balance at the start of this trading day) are needed.");
    if (!isFinite(x.high)) x.high = x.start;
    const r = calc.futFloors(p, x);
    const none = r.floor === -Infinity;
    // a soft daily floor that binds is a pause for the day, as the page says (futWords): never "Breached" while the max-loss
    // floor still holds
    const maxGone = r.max !== null && x.eq <= r.max, pause = !none && r.binds === "daily" && r.soft && !maxGone;
    Object.assign(res, { plan: p.id, plan_label: p.label, size: key, starting_balance: start, inputs: x,
      daily_floor: r.daily, max_loss_floor: r.max,
      // a soft daily floor is not a breach: the breach is the max-loss floor; the daily floor is the pause
      breach_at_equity: none ? null : (r.binds === "daily" && r.soft ? r.max : r.floor),
      ...(r.daily !== null && r.soft ? { pause_at_equity: r.daily } : {}),
      binds: none ? null : (r.binds === "daily" ? "daily loss" : "max loss"), room: none ? null : r.room, breached: !none && r.room <= 0 && !pause,
      paused: pause && r.room <= 0,
      summary: none ? "No loss limit on this stage." : pause
        ? (r.room > 0 ? `Room before the daily pause: ${usd(r.room)}. ` : "Paused for the day. ")
          + `Daily pause at equity ${usd(r.daily)}` + (r.softIf ? " (at or above the starting balance: trading stops for the day, the account is not failed; if the closing fills leave the balance below the starting balance, the account fails)." : " (soft limit: trading stops for the day, the account is not failed).")
          + (r.max !== null ? ` Breach at equity ${usd(r.max)}: the max loss floor.` : "")
        : (r.binds === "daily" && r.soft && maxGone
          ? `Breached. Breach at equity ${usd(r.max)}: the max loss floor.`
          : (r.room > 0 ? `Room before breach: ${usd(r.room)}. ` : "Breached. ")
            + `Breach at equity ${usd(r.floor)}; the ${r.binds === "daily" ? "daily loss" : "max loss"} floor binds.`)
          + (r.max !== null ? ` Max loss floor ${usd(r.max)}.` : "") + (r.daily !== null ? ` Daily floor ${usd(r.daily)}${r.soft ? (r.softIf ? " (at or above the starting balance: ends the day, the account is not failed; if the closing fills leave the balance below the starting balance, the account fails)" : " (soft: ends the day, the account is not failed)") : ""}.` : "")
          + (r.softIf && !r.soft && r.daily !== null ? " The daily floor is below the starting balance: hitting it fails the account." : "") });
    if (r.daily !== null && r.softIf) res.daily_limit_kind = r.soft ? "pause (the daily floor is at or above the starting balance)" : "breach (the daily floor is below the starting balance)";
    else if (r.daily !== null && r.soft) res.daily_limit_kind = "pause (soft: hitting it ends the trading day, the account is not failed)";
    if (start !== sizes[key]) res.balance_scale = `This stage starts at a balance of ${usd(start)}, not ${usd(sizes[key])}: give start_of_day_balance, highest_balance and equity as the dashboard shows them on that scale.`;
    if (p.dailyNone) res.daily_note = p.dailyNone;
    if (p.cohort) res.cohort = p.cohort;
    if (p.cohorts_other) res.other_account_groups = p.cohorts_other.map(c => `${c.note} Give cohort "${c.cohort}" for them.`).join(" ");
    if (p.note) res.plan_note = p.note;
    // the page's line under the calculator for this plan: commissions are not in these numbers
    if (C.costs_by_plan && C.costs_by_plan[p.plan]) res.commissions_note = C.costs_by_plan[p.plan];
    if (r.contracts) res.contracts = r.contracts;
    if (p.max && p.max.mode !== "static") res.highest_balance_meaning = p.max.mode === "trailing" ? "The highest balance so far, open profit included." : "The highest end-of-day balance so far.";
    if (f.futures && f.futures.day_start) res.next_trading_day_start = withNext(f.futures.day_start, now).utc;
  }
  return finish(res);
}

module.exports = { data, getRules, listFirms, compareFirms, ruleChanges, roomBeforeBreach, ToolError, nextStart, MAX_CHARS };
