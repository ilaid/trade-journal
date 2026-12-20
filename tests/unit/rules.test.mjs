import { evaluateRules, tradeViolations, contractSize, hasRules, isLocked, DAY_NAMES } from "../../src/lib/rules.js";

let pass = 0, fail = 0;
const strip = (v) => JSON.parse(JSON.stringify(v).split(String.fromCharCode(0x2066)).join("").split(String.fromCharCode(0x2069)).join(""));
const is = (name, got0, want) => {
  const got = strip(got0);
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}` + (ok ? "" : `\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`));
};

const CT = {
  NQ: [{ id: 1, label: "Micro MNQ" }, { id: 2, label: "E-mini NQ" }],
  ES: [{ id: 3, label: "E-mini ES" }],
};
const ACC = {
  risk_per_trade: 200, max_contracts: 2,
  allowed_instruments: ["NQ"], allowed_sizes: ["micro"],
  session_start: "09:30:00", session_end: "11:30:00",
  trading_days: [1, 2, 3, 4, 5],
  daily_loss_limit: 300, weekly_loss_limit: 600,
  max_trades_day: 3, max_trades_week: 8,
  max_drawdown: 1000, rules_locked_until: "2027-01-30",
};
const t = (id, date, time, instrument, contractTypeId, totalContracts, pnl) =>
  ({ id, date, time, instrument, contractTypeId, totalContracts: String(totalContracts), pnl, exits: [] });

const TRADES = [
  t(1, "2026-12-16", "09:45", "NQ", 1, 1, 100),   // clean
  t(2, "2026-12-16", "10:00", "NQ", 1, 3, -250),  // contracts + risk
  t(3, "2026-12-16", "12:00", "ES", 3, 1, -50),   // instrument + size + session
  t(4, "2026-12-14", "09:40", "NQ", 2, 1, 80),    // size (mini)
  t(5, "2026-12-13", "10:00", "NQ", 1, 1, -40),   // Sunday
];
const TODAY = "2026-12-16";

// The whole fixture rests on these weekdays, so prove them rather than assume.
is("2026-12-16 is Wednesday", DAY_NAMES[new Date("2026-12-16T00:00:00").getDay()], "רביעי");
is("2026-12-14 is Monday", DAY_NAMES[new Date("2026-12-14T00:00:00").getDay()], "שני");
is("2026-12-13 is Sunday", DAY_NAMES[new Date("2026-12-13T00:00:00").getDay()], "ראשון");

is("micro contract detected", contractSize(TRADES[0], CT), "micro");
is("mini contract detected", contractSize(TRADES[3], CT), "mini");
is("unknown contract -> null", contractSize({ instrument: "NQ", contractTypeId: 99 }, CT), null);

is("clean trade has no violations", tradeViolations(ACC, TRADES[0], CT).map((v) => v.ruleId), []);
is("oversized losing trade", tradeViolations(ACC, TRADES[1], CT).map((v) => v.ruleId).sort(), ["max_contracts", "risk_per_trade"]);
is("wrong instrument, size and hour", tradeViolations(ACC, TRADES[2], CT).map((v) => v.ruleId).sort(), ["allowed_instruments", "allowed_sizes", "session"]);
is("mini on an allowed day", tradeViolations(ACC, TRADES[3], CT).map((v) => v.ruleId), ["allowed_sizes"]);
is("trade on a non-trading day", tradeViolations(ACC, TRADES[4], CT).map((v) => v.ruleId), ["trading_days"]);

is("a trade with no time is not judged on hours",
   tradeViolations(ACC, t(9, "2026-12-16", "", "NQ", 1, 1, 10), CT).map((v) => v.ruleId), []);
is("a winning trade bigger than the risk cap is not a breach",
   tradeViolations(ACC, t(10, "2026-12-16", "10:00", "NQ", 1, 1, 900), CT).map((v) => v.ruleId), []);

const r = evaluateRules(ACC, TRADES, { todayKey: TODAY, CT });
const rule = (id) => r.rules.find((x) => x.id === id);

is("total violations", r.violations.length, 7);
is("trades with at least one breach", r.dirtyTrades, 4);
is("clean rate", r.cleanRate, 20);
is("lock is live", r.locked, true);
is("lock expires", isLocked({ rules_locked_until: "2026-12-15" }, TODAY), false);

is("daily loss uses today only", [rule("daily_loss").value, rule("daily_loss").state], [200, "ok"]);
is("daily loss text", rule("daily_loss").text, "-$200.00 · נשאר +$100.00 מתוך $300");
is("weekly loss spans Mon-Wed, not Sunday", [rule("weekly_loss").value, rule("weekly_loss").state], [120, "ok"]);
is("trades today at the cap reads as near", [rule("max_trades_day").value, rule("max_trades_day").state], [3, "near"]);
is("trades this week", [rule("max_trades_week").value, rule("max_trades_week").state], [4, "ok"]);

is("per-trade rules breached today",
   r.rules.filter((x) => x.state === "breached").map((x) => x.id).sort(),
   ["allowed_instruments", "allowed_sizes", "max_contracts", "risk_per_trade", "session"]);
is("yesterday's day-of-week breach is not today's", rule("trading_days").state, "ok");

// A daily cap given as a percentage of the firm's drawdown.
const pct = evaluateRules({ daily_loss_pct: 10, max_drawdown: 1000 }, [t(1, TODAY, "10:00", "NQ", 1, 1, -90)], { todayKey: TODAY, CT });
is("daily cap from percentage of drawdown, 90% used", [pct.rules[0].limit, pct.rules[0].value, pct.rules[0].state], [100, 90, "near"]);
const atCap = evaluateRules({ daily_loss_pct: 10, max_drawdown: 1000 }, [t(1, TODAY, "10:00", "NQ", 1, 1, -100)], { todayKey: TODAY, CT });
is("reaching the cap exactly is a breach", atCap.rules[0].state, "breached");

is("an account with no rules yields none", evaluateRules({}, TRADES, { todayKey: TODAY, CT }).rules, []);
is("hasRules false on a bare account", hasRules({ name: "x", size: 25000 }), false);
is("hasRules true once one rule is set", hasRules({ max_contracts: 2 }), true);
is("cleanRate is null with no trades", evaluateRules(ACC, [], { todayKey: TODAY, CT }).cleanRate, null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
