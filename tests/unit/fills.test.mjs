import { detectMapping, looksLikeFills, aggregateFills } from "../../src/lib/csvImport.js";

let pass = 0, fail = 0;
const is = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}` + (ok ? "" : `\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`));
};
const round = (n) => Math.round(n * 1e6) / 1e6;

// ---- column detection -----------------------------------------------------
const FILL_HEADERS = ["Timestamp", "Symbol", "B/S", "Filled Qty", "Avg Fill Price", "P/L", "Order ID"];
const m1 = detectMapping(FILL_HEADERS);
is("fills export: date", m1.date?.column, "Timestamp");
is("fills export: symbol", m1.instrument?.column, "Symbol");
is("fills export: side", m1.direction?.column, "B/S");
is("fills export: qty", m1.contracts?.column, "Filled Qty");
is("fills export: price", m1.price?.column, "Avg Fill Price");
is("fills export: pnl", m1.pnl?.column, "P/L");
is("fills export: id", m1.externalId?.column, "Order ID");
is("fills export has no exit price", m1.exitPrice, undefined);
is("fills export is detected as fills", looksLikeFills(FILL_HEADERS), true);

const RT_HEADERS = ["Trade Date", "Entry Time", "Instrument", "Side", "Entry Price", "Exit Price", "Quantity", "Net P&L", "Trade ID"];
const m2 = detectMapping(RT_HEADERS);
is("round-trip export: entry price", m2.entryPrice?.column, "Entry Price");
is("round-trip export: exit price", m2.exitPrice?.column, "Exit Price");
is("round-trip export: date", m2.date?.column, "Trade Date");
is("round-trip export: time", m2.time?.column, "Entry Time");
is("round-trip export: qty", m2.contracts?.column, "Quantity");
is("round-trip export: pnl", m2.pnl?.column, "Net P&L");
is("round-trip export is not fills", looksLikeFills(RT_HEADERS), false);

// ---- fills -> round trips -------------------------------------------------
const MAP = {
  date: { column: "Date" }, time: { column: "Time" }, instrument: { column: "Symbol" },
  direction: { column: "Side" }, contracts: { column: "Qty" }, price: { column: "Price" },
};
const MAP_PNL = { ...MAP, pnl: { column: "PnL" } };
const f = (date, time, sym, side, qty, price, pnl) => ({ Date: date, Time: time, Symbol: sym, Side: side, Qty: String(qty), Price: String(price), PnL: pnl == null ? "" : String(pnl) });
const D = "2026-12-16";

let r = aggregateFills([f(D, "09:30", "NQ", "Buy", 2, 100), f(D, "10:00", "NQ", "Sell", 2, 110)], MAP);
is("simple round trip -> one trade", r.length, 1);
is("simple round trip shape",
   [r[0].direction, r[0].entryPrice, r[0].exitPrice, r[0].contracts, r[0].exits.length, r[0].time],
   ["Long", 100, 110, 2, 1, "09:30"]);
is("no P&L column leaves pnl null", r[0].pnl, null);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 1, 100), f(D, "09:40", "NQ", "Buy", 1, 102), f(D, "10:00", "NQ", "Sell", 2, 110)], MAP);
is("scaling in averages the entry", [r.length, r[0].entryPrice, r[0].contracts], [1, 101, 2]);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 3, 100), f(D, "10:00", "NQ", "Sell", 1, 105), f(D, "10:30", "NQ", "Sell", 2, 110)], MAP);
is("scaling out keeps each exit", r[0].exits.map((e) => [e.exitPrice, e.contracts]), [[105, 1], [110, 2]]);
is("scaling out averages the exit", round(r[0].exitPrice), round((105 + 220) / 3));

r = aggregateFills([f(D, "09:30", "ES", "Sell", 2, 100), f(D, "10:00", "ES", "Buy", 2, 95)], MAP);
is("short round trip", [r.length, r[0].direction, r[0].entryPrice, r[0].exitPrice], [1, "Short", 100, 95]);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 1, 100), f(D, "10:00", "NQ", "Sell", 2, 110)], MAP);
is("a flip closes the first trade and leaves the new one open", [r.length, r[0].direction, r[0].contracts], [1, "Long", 1]);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 1, 100), f(D, "10:00", "NQ", "Sell", 2, 110), f(D, "10:30", "NQ", "Buy", 1, 105)], MAP);
is("a flip that closes gives two trades",
   r.map((x) => [x.direction, x.entryPrice, x.exitPrice, x.contracts]),
   [["Long", 100, 110, 1], ["Short", 110, 105, 1]]);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 2, 100)], MAP);
is("a position still open at the end is not a trade", r.length, 0);

r = aggregateFills(
  [f(D, "09:30", "NQ", "Buy", 1, 100), f(D, "09:31", "ES", "Sell", 1, 50), f(D, "09:40", "ES", "Buy", 1, 45), f(D, "10:00", "NQ", "Sell", 1, 110)],
  MAP
);
// Trades come back in entry order, so NQ (09:30) precedes ES (09:31).
is("symbols do not contaminate each other",
   r.map((x) => [x.instrument, x.direction, x.entryPrice, x.exitPrice]),
   [["NQ", "Long", 100, 110], ["ES", "Short", 50, 45]]);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 2, 100, ""), f(D, "10:00", "NQ", "Sell", 2, 110, 400)], MAP_PNL);
is("a stated P&L is carried, not recomputed", [r[0].pnl, r[0].exits[0].pnl], [400, 400]);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 4, 100, ""), f(D, "10:00", "NQ", "Sell", 1, 105, 50), f(D, "10:30", "NQ", "Sell", 3, 110, 450)], MAP_PNL);
is("a stated P&L splits across the exits it closed", [r[0].exits.map((e) => e.pnl), r[0].pnl], [[50, 450], 500]);

r = aggregateFills([f(D, "10:00", "NQ", "Sell", 2, 110), f(D, "09:30", "NQ", "Buy", 2, 100)], MAP);
is("rows out of order are sorted before matching", [r.length, r[0].direction, r[0].entryPrice], [1, "Long", 100]);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 2, 100), { Date: "", Time: "", Symbol: "", Side: "", Qty: "", Price: "" }, f(D, "10:00", "NQ", "Sell", 2, 110)], MAP);
is("unreadable rows are skipped, not fatal", r.length, 1);

r = aggregateFills([f(D, "09:30", "NQ", "Buy", 2, "1,250.25"), f(D, "10:00", "NQ", "Sell", 2, "$1,260.75")], MAP);
is("thousands separators and dollar signs are tolerated", [r[0].entryPrice, r[0].exitPrice], [1250.25, 1260.75]);

r = aggregateFills(
  [f(D, "09:30", "NQ", "Buy", 2, 100), f(D, "10:00", "NQ", "Sell", 2, 110), f("2026-12-17", "09:30", "NQ", "Buy", 1, 120), f("2026-12-17", "11:00", "NQ", "Sell", 1, 115)],
  MAP
);
is("two sessions give two trades", r.map((x) => [x.date, x.entryPrice, x.exitPrice]), [[D, 100, 110], ["2026-12-17", 120, 115]]);


import { normalizeTime } from "../../src/lib/csvImport.js";
is("time: plain", normalizeTime("09:30"), "09:30");
is("time: with seconds", normalizeTime("9:30:15"), "09:30");
is("time: pm", normalizeTime("1:05 PM"), "13:05");
is("time: midnight am", normalizeTime("12:05 AM"), "00:05");
is("time: noon pm", normalizeTime("12:05 PM"), "12:05");
is("time inside a timestamp", normalizeTime("2026-12-16 09:30"), "09:30");
is("time: none", normalizeTime("2026-12-16"), "");
const ts = aggregateFills([
  { Date: "2026-12-16 09:30", Symbol: "NQ", Side: "Buy", Qty: "1", Price: "100" },
  { Date: "2026-12-16 10:00", Symbol: "NQ", Side: "Sell", Qty: "1", Price: "110" },
], { date: { column: "Date" }, instrument: { column: "Symbol" }, direction: { column: "Side" }, contracts: { column: "Qty" }, price: { column: "Price" } });
is("a timestamp column supplies both date and time", [ts[0].date, ts[0].time], ["2026-12-16", "09:30"]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
