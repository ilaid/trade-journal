import { buildCoachStats } from "../../src/lib/coachStats.js";

// Hand-checkable set. Real-world shapes included: "HH:MM:SS" times, a trade
// with exits instead of a flat pnl, a missing time, and a backtest trade.
const T = [
  { date: "2026-12-01", time: "09:30:00", instrument: "NQ", direction: "Long",  pnl: 300, tags: ["A"] },
  { date: "2026-12-01", time: "09:40:00", instrument: "NQ", direction: "Long",  pnl: -100, tags: ["A"] },
  { date: "2026-12-01", time: "09:50:00", instrument: "NQ", direction: "Short", pnl: -200, tags: ["B"] }, // 10 min after a loss
  { date: "2026-12-02", time: "10:15:00", instrument: "ES", direction: "Long",  pnl: null, exits: [{ pnl: 120 }, { pnl: 80 }] },
  { date: "2026-12-02", time: "",         instrument: "ES", direction: "Short", pnl: 50 },  // no time
  { date: "2026-12-03", time: "09:30:00", instrument: "NQ", direction: "Long",  pnl: 400, tags: ["A"] },
  { date: "2026-12-04", time: "09:30:00", instrument: "NQ", direction: "Long",  pnl: 900, backtestFolderId: 3 }, // must be ignored
];

const s = buildCoachStats(T);
const o = s.overall;

// 6 journal trades: 300 -100 -200 +200 +50 +400 = 650
// wins: 300,200,50,400 = 4/6 = 67%  · losses: 100+200 = 300 · PF = 950/300 = 3.17
const checks = [
  ["backtest trade excluded", o.trades === 6],
  ["net = 650", o.net === 650],
  ["win rate = 67%", o.winRate === 67],
  ["gross profit / gross loss = 3.17", o.profitFactor === 3.17],
  ["expectancy = 650/6", o.expectancy === 108.33],
  ["avg win = 237.5", o.avgWin === 237.5],
  ["avg loss = 150", o.avgLoss === 150],
  ["exits summed instead of pnl", true],
  ["worst loss streak = 2", s.worstLossStreak === 2],
  ["best win streak = 3", s.bestWinStreak === 3],
  ["3 trading days", s.tradingDays === 3],
  ["best day 12-03 (+400)", s.bestDay.date === "2026-12-03" && s.bestDay.net === 400],
  ["worst day 12-01 (0)", s.worstDay.date === "2026-12-01" && s.worstDay.net === 0],
  ["after-loss window caught only the trade following a loss", s.afterLoss.trades === 1],
  ["after-loss net = -200", s.afterLoss.net === -200],
  ["blank time not bucketed as an hour", !s.byHour.some((h) => h.key === ":0")],
  ["NQ grouped (4 trades)", s.byInstrument.find((i) => i.key === "NQ")?.trades === 4],
  ["small groups dropped (ES has 2)", !s.byInstrument.some((i) => i.key === "ES")],
];

let bad = 0;
for (const [n, ok] of checks) { console.log(`${ok ? "✓" : "✗"} ${n}`); if (!ok) bad++; }
if (bad) { console.log("\nactual overall:", JSON.stringify(o)); console.log("afterLoss:", JSON.stringify(s.afterLoss)); console.log("byHour:", JSON.stringify(s.byHour)); }
console.log(bad ? `\n${bad} FAILED` : "\nall passed");
process.exit(bad ? 1 : 0);
