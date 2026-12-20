// Deterministic statistics for the AI coach.
//
// The model is only ever asked to interpret these numbers, never to compute
// them: an LLM doing arithmetic over dozens of trades invents figures, and a
// journal that reports a made-up win rate is worse than no journal at all.
import { tPnL } from "./calc";

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

const r2 = (n) => Math.round(n * 100) / 100;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

function block(trades) {
  const pnls = trades.map(tPnL);
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p < 0);
  const grossWin = sum(wins);
  const grossLoss = Math.abs(sum(losses));
  return {
    trades: trades.length,
    net: r2(sum(pnls)),
    winRate: trades.length ? Math.round((wins.length / trades.length) * 100) : 0,
    avgWin: wins.length ? r2(grossWin / wins.length) : 0,
    avgLoss: losses.length ? r2(grossLoss / losses.length) : 0,
    // Infinite profit factor is meaningless to report, so a lossless sample
    // says null rather than pretending to a number.
    profitFactor: grossLoss ? r2(grossWin / grossLoss) : null,
    expectancy: trades.length ? r2(sum(pnls) / trades.length) : 0,
  };
}

const groupBy = (trades, keyOf) => {
  const m = new Map();
  for (const t of trades) {
    const k = keyOf(t);
    if (k === null || k === undefined || k === "") continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(t);
  }
  return m;
};

// Only break a group out when it holds enough trades to mean anything.
const breakdown = (trades, keyOf, minTrades = 3) =>
  [...groupBy(trades, keyOf)]
    .filter(([, ts]) => ts.length >= minTrades)
    .map(([key, ts]) => ({ key: String(key), ...block(ts) }))
    .sort((a, b) => b.net - a.net);

const hourOf = (t) => {
  const h = String(t.time || "").slice(0, 2);
  return /^\d\d$/.test(h) ? `${h}:00` : null;
};

// Minutes between two trades on the same day, or null across days.
function gapMinutes(prev, next) {
  if (!prev.date || !next.date || prev.date !== next.date) return null;
  const mins = (t) => {
    const m = String(t.time || "").match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = mins(prev);
  const b = mins(next);
  return a === null || b === null ? null : b - a;
}

// A trade opened soon after a loss, on the same day. Not proof of revenge
// trading on its own — what matters is how that subset performs.
function afterLoss(trades, windowMin = 20) {
  const ordered = [...trades].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const flagged = [];
  for (let i = 1; i < ordered.length; i++) {
    if (tPnL(ordered[i - 1]) >= 0) continue;
    const gap = gapMinutes(ordered[i - 1], ordered[i]);
    if (gap !== null && gap >= 0 && gap <= windowMin) flagged.push(ordered[i]);
  }
  return { windowMin, ...block(flagged) };
}

// Does the day get worse the more trades it holds?
function byTradesPerDay(trades) {
  const days = groupBy(trades, (t) => t.date);
  const buckets = { "1-2": [], "3-4": [], "5+": [] };
  for (const [, ts] of days) {
    const k = ts.length <= 2 ? "1-2" : ts.length <= 4 ? "3-4" : "5+";
    buckets[k].push(...ts);
  }
  return Object.entries(buckets)
    .filter(([, ts]) => ts.length)
    .map(([key, ts]) => ({ key, days: new Set(ts.map((t) => t.date)).size, ...block(ts) }));
}

function streaks(trades) {
  const ordered = [...trades].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  let bestWin = 0;
  let worstLoss = 0;
  let w = 0;
  let l = 0;
  for (const t of ordered) {
    const p = tPnL(t);
    if (p > 0) {
      w++;
      l = 0;
      bestWin = Math.max(bestWin, w);
    } else if (p < 0) {
      l++;
      w = 0;
      worstLoss = Math.max(worstLoss, l);
    }
  }
  return { bestWinStreak: bestWin, worstLossStreak: worstLoss };
}

function dayResults(trades) {
  const days = [...groupBy(trades, (t) => t.date)].map(([date, ts]) => ({ date, net: r2(sum(ts.map(tPnL))) }));
  days.sort((a, b) => a.date.localeCompare(b.date));
  const best = days.reduce((a, d) => (!a || d.net > a.net ? d : a), null);
  const worst = days.reduce((a, d) => (!a || d.net < a.net ? d : a), null);
  return { tradingDays: days.length, bestDay: best, worstDay: worst };
}

export function buildCoachStats(trades) {
  const list = (trades || []).filter((t) => !t.backtestFolderId);
  if (!list.length) return null;
  const dates = list.map((t) => t.date).filter(Boolean).sort();
  return {
    overall: block(list),
    period: { from: dates[0] || null, to: dates[dates.length - 1] || null },
    ...dayResults(list),
    ...streaks(list),
    byDayOfWeek: breakdown(list, (t) => (t.date ? DAY_NAMES[new Date(`${t.date}T12:00:00`).getDay()] : null)),
    byHour: breakdown(list, hourOf),
    byInstrument: breakdown(list, (t) => t.instrument),
    byDirection: breakdown(list, (t) => t.direction, 1),
    bySetup: breakdown(list, (t) => (t.tags || [])[0]),
    afterLoss: afterLoss(list),
    byTradesPerDay: byTradesPerDay(list),
  };
}
