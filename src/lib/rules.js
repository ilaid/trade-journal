import { tPnL, wk, f$ } from "./calc";

// The rules a trader imposes on themselves, checked against what they actually
// did. Every number here comes from the trades, never from a model: a guard
// that reports an invented figure is worse than no guard at all.

export const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const SIZE_NAMES = { micro: "מיקרו", mini: "מיני / רגיל" };

const num = (v) => (v == null || v === "" ? null : Number(v));
const list = (v) => (Array.isArray(v) && v.length ? v : null);
// Postgres returns a `time` as "09:30:00"; trades store "09:30".
const hhmm = (t) => (t ? String(t).slice(0, 5) : null);
const dayOf = (date) => (date ? new Date(date + "T00:00:00").getDay() : null);
// Hebrew sentences that carry dollar figures: without an isolate the bidi
// algorithm drags the "$" and the sign to the wrong end of the number.
const ltr = (s) => `\u2066${s}\u2069`;
const money = (n) => ltr(f$(n));
const capD = (n) => ltr(`$${n}`);

// Micros live as a *contract* under the parent instrument ("Micro MNQ" under
// NQ), so the size has to be read off the contract, not the symbol.
export function contractSize(trade, CT) {
  const contracts = (CT || {})[trade.instrument] || [];
  const c = contracts.find((x) => x.id === trade.contractTypeId);
  if (!c) return null;
  return /micro/i.test(c.label || "") ? "micro" : "mini";
}

// Does the account have any self-imposed rule at all?
export function hasRules(a) {
  if (!a) return false;
  return [
    a.daily_loss_limit, a.daily_loss_pct, a.weekly_loss_limit, a.risk_per_trade,
    a.max_contracts, a.max_trades_day, a.max_trades_week, a.max_drawdown,
  ].some((v) => v != null) || [a.allowed_instruments, a.allowed_sizes, a.trading_days].some((v) => list(v))
    || !!a.session_start || !!a.session_end;
}

export const isLocked = (a, todayKey) => !!a?.rules_locked_until && a.rules_locked_until >= todayKey;

// --- Per-trade rules -------------------------------------------------------
// Rules a single trade can break on its own, as opposed to limits that only a
// day or a week of trading can exceed.
export function tradeViolations(account, trade, CT) {
  if (!account) return [];
  const out = [];

  const riskCap = num(account.risk_per_trade);
  const pnl = tPnL(trade);
  if (riskCap != null && pnl < 0 && Math.abs(pnl) > riskCap) {
    out.push({ ruleId: "risk_per_trade", label: "סיכון לעסקה", detail: `הפסד ${money(pnl)} מול תקרה של ${capD(riskCap)}` });
  }

  const maxContracts = num(account.max_contracts);
  const contracts = Number(trade.totalContracts || 0);
  if (maxContracts != null && contracts > maxContracts) {
    out.push({ ruleId: "max_contracts", label: "כמות חוזים", detail: `${ltr(contracts)} חוזים מול תקרה של ${ltr(maxContracts)}` });
  }

  const instruments = list(account.allowed_instruments);
  if (instruments && trade.instrument && !instruments.includes(trade.instrument)) {
    out.push({ ruleId: "allowed_instruments", label: "מכשירים מותרים", detail: `${trade.instrument} אינו ברשימה (${instruments.join(", ")})` });
  }

  const sizes = list(account.allowed_sizes);
  const size = contractSize(trade, CT);
  if (sizes && size && !sizes.includes(size)) {
    out.push({ ruleId: "allowed_sizes", label: "גודל חוזה", detail: `${SIZE_NAMES[size] || size} אינו מותר` });
  }

  const start = hhmm(account.session_start);
  const end = hhmm(account.session_end);
  if (trade.time) {
    if (start && trade.time < start) out.push({ ruleId: "session", label: "שעות מסחר", detail: `כניסה ב-${ltr(trade.time)}, לפני ${ltr(start)}` });
    else if (end && trade.time > end) out.push({ ruleId: "session", label: "שעות מסחר", detail: `כניסה ב-${ltr(trade.time)}, אחרי ${ltr(end)}` });
  }

  const days = list(account.trading_days);
  const d = dayOf(trade.date);
  if (days && d != null && !days.includes(d)) {
    out.push({ ruleId: "trading_days", label: "ימי מסחר", detail: `יום ${DAY_NAMES[d]} אינו יום מסחר` });
  }

  return out;
}

// --- Live status -----------------------------------------------------------
// `trades` must already be limited to this account's journal trades.
export function evaluateRules(account, trades, { todayKey, CT } = {}) {
  const rules = [];
  const violations = [];
  if (!account) return { rules, violations, cleanRate: null, locked: false };

  const all = trades || [];
  for (const t of all) {
    for (const v of tradeViolations(account, t, CT)) {
      violations.push({ ...v, tradeId: t.id, date: t.date, time: t.time || "", pnl: tPnL(t) });
    }
  }

  const today = all.filter((t) => t.date === todayKey);
  const weekKey = todayKey ? wk(todayKey) : null;
  const week = weekKey ? all.filter((t) => t.date && wk(t.date) === weekKey) : [];
  const sumPnl = (ts) => ts.reduce((s, t) => s + tPnL(t), 0);

  // A money cap: how much of the allowance today's (or this week's) losses ate.
  const lossRule = (id, label, cap, periodTrades) => {
    if (cap == null) return;
    const pnl = sumPnl(periodTrades);
    const used = Math.max(0, -pnl);
    rules.push({
      id,
      label,
      limit: cap,
      value: used,
      state: used >= cap ? "breached" : used >= cap * 0.7 ? "near" : "ok",
      text: `${money(pnl)} · נשאר ${money(Math.max(0, cap - used))} מתוך ${capD(cap)}`,
    });
  };

  // Explicit dollars win; otherwise a percentage of the firm's max drawdown.
  const maxDD = num(account.max_drawdown);
  const dailyCap =
    num(account.daily_loss_limit) ?? (num(account.daily_loss_pct) != null && maxDD != null ? (num(account.daily_loss_pct) / 100) * maxDD : null);
  lossRule("daily_loss", "הפסד יומי", dailyCap, today);
  lossRule("weekly_loss", "הפסד שבועי", num(account.weekly_loss_limit), week);

  const countRule = (id, label, cap, periodTrades) => {
    if (cap == null) return;
    const n = periodTrades.length;
    rules.push({
      id,
      label,
      limit: cap,
      value: n,
      state: n > cap ? "breached" : n >= cap ? "near" : "ok",
      text: `${ltr(n)} מתוך ${ltr(cap)}`,
    });
  };
  countRule("max_trades_day", "עסקאות ביום", num(account.max_trades_day), today);
  countRule("max_trades_week", "עסקאות בשבוע", num(account.max_trades_week), week);

  // Per-trade rules read as "did anything today break this?".
  const todayBroke = (id) => violations.filter((v) => v.ruleId === id && v.date === todayKey).length;
  const perTrade = [
    ["risk_per_trade", "סיכון לעסקה", num(account.risk_per_trade) != null, `עד ${capD(num(account.risk_per_trade))} הפסד לעסקה`],
    ["max_contracts", "כמות חוזים", num(account.max_contracts) != null, `עד ${ltr(num(account.max_contracts))} חוזים`],
    ["allowed_instruments", "מכשירים מותרים", !!list(account.allowed_instruments), (list(account.allowed_instruments) || []).join(", ")],
    ["allowed_sizes", "גודל חוזה", !!list(account.allowed_sizes), (list(account.allowed_sizes) || []).map((s) => SIZE_NAMES[s] || s).join(", ")],
    ["session", "שעות מסחר", !!(account.session_start || account.session_end), `${ltr(hhmm(account.session_start) || "—")} עד ${ltr(hhmm(account.session_end) || "—")}`],
    ["trading_days", "ימי מסחר", !!list(account.trading_days), (list(account.trading_days) || []).map((d) => DAY_NAMES[d]).join(", ")],
  ];
  for (const [id, label, on, text] of perTrade) {
    if (!on) continue;
    const broke = todayBroke(id);
    const breachText = broke === 1 ? "עסקה אחת חרגה היום" : `${ltr(broke)} עסקאות חרגו היום`;
    rules.push({ id, label, limit: null, value: broke, state: broke ? "breached" : "ok", text: broke ? `${breachText} · ${text}` : text });
  }

  const dirty = new Set(violations.map((v) => v.tradeId));
  return {
    rules,
    violations,
    // Share of trades that broke no per-trade rule. Null with nothing to judge.
    cleanRate: all.length ? Math.round(((all.length - dirty.size) / all.length) * 100) : null,
    dirtyTrades: dirty.size,
    totalTrades: all.length,
    locked: isLocked(account, todayKey),
  };
}

// --- Discipline across every account that has rules --------------------------
// Used by the coach tab: how often the trader actually kept to what they set.
export function disciplineSummary(accounts, trades, { CT, todayKey } = {}) {
  const perAccount = [];
  const byRule = {};
  let total = 0;
  const dirtyIds = new Set();
  const recent = [];

  for (const a of accounts || []) {
    if (!hasRules(a)) continue;
    const mine = (trades || []).filter((t) => t.accountId === a.id);
    if (!mine.length) continue;
    const r = evaluateRules(a, mine, { todayKey, CT });
    total += r.totalTrades;
    for (const v of r.violations) {
      dirtyIds.add(v.tradeId);
      byRule[v.ruleId] = byRule[v.ruleId] || { ruleId: v.ruleId, label: v.label, count: 0 };
      byRule[v.ruleId].count += 1;
      recent.push({ ...v, account: a.name });
    }
    perAccount.push({ account: a.name, trades: r.totalTrades, breaches: r.violations.length, cleanRate: r.cleanRate, locked: r.locked });
  }

  if (!total) return null;
  recent.sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time));
  return {
    totalTrades: total,
    dirtyTrades: dirtyIds.size,
    cleanRate: Math.round(((total - dirtyIds.size) / total) * 100),
    byRule: Object.values(byRule).sort((x, y) => y.count - x.count),
    perAccount,
    recent: recent.slice(0, 12),
  };
}
