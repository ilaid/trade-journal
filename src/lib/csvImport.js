import Papa from "papaparse";

// v1 scope: each CSV row is one already-completed round-trip trade (entry +
// exit + optional P&L in a single row) — matches most brokers' "trade
// history" / "performance report" exports. Execution/fill-level reconciliation
// (grouping many partial-fill rows into one trade) is explicitly out of scope.

export const IMPORT_FIELDS = [
  { key: "date", label: "Date", required: true },
  { key: "time", label: "Time", required: false },
  { key: "instrument", label: "Instrument symbol (e.g. ES, NQ)", required: true },
  { key: "direction", label: "Direction (Long/Short)", required: true },
  { key: "entryPrice", label: "Entry price", required: true },
  { key: "exitPrice", label: "Exit price", required: true },
  { key: "contracts", label: "Contracts", required: false },
  { key: "pnl", label: "P&L (optional — recomputed if blank)", required: false },
  { key: "externalId", label: "Broker trade ID (optional — used for de-dupe)", required: false },
  { key: "notes", label: "Notes", required: false },
];

// The columns a fills (execution) export needs. There is no exit price: the
// aggregator works out which fills closed which, so one price column is enough.
export const FILL_FIELDS = [
  { key: "date", label: "\u05ea\u05d0\u05e8\u05d9\u05da", required: true },
  { key: "time", label: "\u05e9\u05e2\u05d4", required: false },
  { key: "instrument", label: "\u05e1\u05d9\u05de\u05d1\u05d5\u05dc (ES, NQ, MNQ\u2026)", required: true },
  { key: "direction", label: "\u05db\u05d9\u05d5\u05d5\u05df \u05d4\u05e4\u05e7\u05d5\u05d3\u05d4 (Buy/Sell)", required: true },
  { key: "contracts", label: "\u05db\u05de\u05d5\u05ea", required: true },
  { key: "price", label: "\u05de\u05d7\u05d9\u05e8 \u05d4\u05d1\u05d9\u05e6\u05d5\u05e2", required: true },
  { key: "pnl", label: "\u05e8\u05d5\u05d5\u05d7/\u05d4\u05e4\u05e1\u05d3 \u05dc\u05e4\u05e7\u05d5\u05d3\u05d4 (\u05d0\u05dd \u05d9\u05e9 \u2014 \u05d0\u05d7\u05e8\u05ea \u05d9\u05d7\u05d5\u05e9\u05d1)", required: false },
  { key: "externalId", label: "\u05de\u05d6\u05d4\u05d4 \u05e4\u05e7\u05d5\u05d3\u05d4", required: false },
];
export const FILL_REQUIRED = FILL_FIELDS.filter((f) => f.required);

export function parseCsvFile(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => resolve({ headers: results.meta.fields || [], rows: results.data }),
      error: (err) => reject(err),
    });
  });
}

const DIRECTION_ALIASES = {
  long: "Long",
  buy: "Long",
  b: "Long",
  l: "Long",
  short: "Short",
  sell: "Short",
  s: "Short",
  sh: "Short",
};

export function normalizeDirection(raw) {
  if (!raw) return "";
  return DIRECTION_ALIASES[String(raw).trim().toLowerCase()] || "";
}

// Accepts YYYY-MM-DD, MM/DD/YYYY, M/D/YY, DD-MM-YYYY (best-effort); returns
// YYYY-MM-DD or "" if unparseable.
export function normalizeDate(raw) {
  if (!raw) return "";
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    let [, a, b, y] = m;
    if (y.length === 2) y = `20${y}`;
    return `${y}-${a.padStart(2, "0")}-${b.padStart(2, "0")}`;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

// Accepts "09:30", "9:30:15", "1:05 PM"; returns "HH:MM" or "". Brokers often
// put the clock inside the timestamp column rather than one of its own.
export function normalizeTime(raw) {
  const m = String(raw || "").match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])\.?m?\.?/i) || String(raw || "").match(/(\d{1,2}):(\d{2})/);
  if (!m) return "";
  let h = parseInt(m[1], 10);
  const mer = (m[3] || "").toLowerCase();
  if (mer === "p" && h < 12) h += 12;
  if (mer === "a" && h === 12) h = 0;
  if (h > 23) return "";
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

export function applyMapping(rows, mapping) {
  const get = (row, field) => {
    const col = mapping[field]?.column;
    return col ? row[col] : undefined;
  };

  return rows.map((row, idx) => {
    const errors = [];
    const direction = normalizeDirection(get(row, "direction"));
    if (!direction) errors.push("direction");

    const instrument = (get(row, "instrument") || "").trim().toUpperCase();
    if (!instrument) errors.push("instrument");

    const date = normalizeDate(get(row, "date"));
    if (!date) errors.push("date");

    const entryPrice = parseFloat(get(row, "entryPrice"));
    if (Number.isNaN(entryPrice)) errors.push("entryPrice");

    const exitPrice = parseFloat(get(row, "exitPrice"));
    if (Number.isNaN(exitPrice)) errors.push("exitPrice");

    const contractsRaw = parseFloat(get(row, "contracts"));
    const contracts = Number.isNaN(contractsRaw) || contractsRaw <= 0 ? 1 : contractsRaw;

    const pnlRaw = get(row, "pnl");
    const pnl = pnlRaw !== undefined && pnlRaw !== "" && !Number.isNaN(parseFloat(pnlRaw)) ? parseFloat(pnlRaw) : null;

    return {
      _rowIndex: idx,
      _errors: errors,
      date,
      time: normalizeTime(get(row, "time")) || normalizeTime(get(row, "date")),
      instrument,
      direction,
      entryPrice,
      exitPrice,
      contracts,
      pnl,
      externalId: (get(row, "externalId") || "").trim() || null,
      notes: get(row, "notes") || "",
    };
  });
}

// existingTrades: array of the app's in-memory flat trade objects.
export function detectDuplicates(normalizedRows, existingTrades, broker) {
  const existingExternalIds = new Set(existingTrades.filter((t) => t.broker === broker && t.externalId).map((t) => t.externalId));
  const existingComposite = new Set(existingTrades.map((t) => `${t.date}|${t.instrument}|${t.direction}|${t.entryPrice}|${t.totalContracts}`));

  return normalizedRows.map((r) => {
    const isDuplicate = (r.externalId && existingExternalIds.has(r.externalId)) || existingComposite.has(`${r.date}|${r.instrument}|${r.direction}|${r.entryPrice}|${r.contracts}`);
    return { ...r, isDuplicate };
  });
}

// --- Column auto-detection -------------------------------------------------
// Brokers all export the same handful of columns under different names.
// Guessing them saves the trader a mapping screen they get wrong anyway.

const PATTERNS = {
  date: [/^date$/, /^trade.?date$/, /^entry.?date$/, /^filled.?date$/, /^(date.?\/?.?time|datetime|timestamp)$/, /date/],
  time: [/^time$/, /^entry.?time$/, /^fill.?time$/, /time$/],
  instrument: [/^symbol$/, /^instrument$/, /^contract$/, /^ticker$/, /^product$/, /^market$/, /symbol|instrument|contract/],
  direction: [/^side$/, /^direction$/, /^b\/s$/, /^buy\/sell$/, /^action$/, /^position$/, /side|direction|buy.?sell/],
  entryPrice: [/^entry.?price$/, /^avg.?entry(.?price)?$/, /^open.?price$/, /^price.?in$/, /^buy.?price$/, /entry.*price|price.*entry/],
  exitPrice: [/^exit.?price$/, /^avg.?exit(.?price)?$/, /^close.?price$/, /^price.?out$/, /^sell.?price$/, /exit.*price|price.*exit|clos(e|ing).*price/],
  contracts: [/^qty$/, /^quantity$/, /^contracts$/, /^size$/, /^filled.?qty$/, /^volume$/, /^lots$/, /qty|quantity|contracts|size|volume/],
  pnl: [/^p&?\/?l$/, /^pnl$/, /^profit$/, /^net.?p&?\/?l$/, /^realized.?p&?\/?l$/, /^gross.?p&?\/?l$/, /p.?n.?l|profit|realized/],
  externalId: [/^(order|trade|exec(ution)?|position|fill).?id$/, /^id$/, /(order|trade|exec|fill).?(id|number|#)/],
  notes: [/^notes?$/, /^comments?$/, /^description$/, /note|comment/],
  price: [/^price$/, /^fill.?price$/, /^avg.?price$/, /^executed.?price$/, /^limit.?price$/, /price/],
};

const clean = (h) => String(h || "").trim().toLowerCase().replace(/\s+/g, " ");

// Each field takes the best header no earlier field already claimed, in the
// order given, so "entry price" is not stolen by the looser /price/ pattern.
export function detectMapping(headers, fields = Object.keys(PATTERNS)) {
  const taken = new Set();
  const out = {};
  for (const field of fields) {
    const patterns = PATTERNS[field] || [];
    let best = null;
    let bestRank = Infinity;
    for (const h of headers || []) {
      if (taken.has(h)) continue;
      const c = clean(h);
      const rank = patterns.findIndex((re) => re.test(c));
      if (rank !== -1 && rank < bestRank) {
        best = h;
        bestRank = rank;
      }
    }
    if (best) {
      out[field] = { column: best };
      taken.add(best);
    }
  }
  return out;
}

// A fills (execution) export has a side, a quantity and one price per row —
// and crucially no exit price, because each row is half of a trade.
export function looksLikeFills(headers) {
  const m = detectMapping(headers);
  return !!(m.direction && m.contracts && (m.price || m.entryPrice) && !m.exitPrice);
}

// --- Fills into round trips ------------------------------------------------
// A trade is the span from flat to flat. Entries are averaged; every reducing
// fill becomes its own exit, so partial take-profits survive the import.

const nn = (v) => {
  const n = parseFloat(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isNaN(n) ? null : n;
};

export function aggregateFills(rows, mapping) {
  const col = (row, field) => {
    const c = mapping[field]?.column;
    return c ? row[c] : undefined;
  };
  const priceField = mapping.price ? "price" : "entryPrice";

  const fills = [];
  for (let i = 0; i < (rows || []).length; i++) {
    const row = rows[i];
    const direction = normalizeDirection(col(row, "direction"));
    const instrument = String(col(row, "instrument") || "").trim().toUpperCase();
    const date = normalizeDate(col(row, "date"));
    const qty = nn(col(row, "contracts"));
    const price = nn(col(row, priceField));
    if (!direction || !instrument || !date || !qty || qty <= 0 || price == null) continue;
    fills.push({
      i,
      date,
      time: normalizeTime(col(row, "time")) || normalizeTime(col(row, "date")),
      instrument,
      signed: direction === "Long" ? qty : -qty,
      price,
      pnl: nn(col(row, "pnl")),
      externalId: String(col(row, "externalId") || "").trim() || null,
    });
  }

  fills.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.i - b.i);

  const bySymbol = {};
  for (const f of fills) (bySymbol[f.instrument] = bySymbol[f.instrument] || []).push(f);

  const trades = [];
  for (const [instrument, list] of Object.entries(bySymbol)) {
    let pos = 0;
    let lots = [];      // FIFO queue of open lots
    let rt = null;      // the round trip being built

    const start = (f, qty) => ({
      date: f.date, time: f.time, instrument,
      direction: qty > 0 ? "Long" : "Short",
      entryQty: 0, entryNotional: 0, exits: [], externalId: f.externalId, fills: 0,
    });
    const finish = () => {
      if (!rt || !rt.entryQty || !rt.exits.length) { rt = null; return; }
      const entryPrice = rt.entryNotional / rt.entryQty;
      const exitQty = rt.exits.reduce((s, e) => s + e.contracts, 0);
      const exitNotional = rt.exits.reduce((s, e) => s + e.exitPrice * e.contracts, 0);
      const anyPnl = rt.exits.some((e) => e.pnl != null);
      trades.push({
        date: rt.date, time: rt.time, instrument, direction: rt.direction,
        entryPrice, exitPrice: exitNotional / exitQty, contracts: rt.entryQty,
        exits: rt.exits,
        // Only claim a P&L the file actually stated; otherwise the importer
        // computes it from the prices and the contract spec.
        pnl: anyPnl ? rt.exits.reduce((s, e) => s + (e.pnl || 0), 0) : null,
        externalId: rt.externalId,
        notes: `יובא מ-${rt.fills} פקודות`,
      });
      rt = null;
    };

    for (const f of list) {
      let remaining = Math.abs(f.signed);
      const sign = Math.sign(f.signed);

      while (remaining > 0) {
        if (pos === 0) {
          rt = rt || start(f, sign);
          lots = [{ qty: remaining, price: f.price }];
          rt.entryQty += remaining;
          rt.entryNotional += remaining * f.price;
          rt.fills += 1;
          pos = sign * remaining;
          remaining = 0;
        } else if (Math.sign(pos) === sign) {
          // adding to the position
          lots.push({ qty: remaining, price: f.price });
          rt.entryQty += remaining;
          rt.entryNotional += remaining * f.price;
          rt.fills += 1;
          pos += sign * remaining;
          remaining = 0;
        } else {
          // reducing, and possibly flipping
          const closable = Math.min(remaining, Math.abs(pos));
          let left = closable;
          const share = f.pnl != null ? f.pnl / Math.abs(f.signed) : null;
          while (left > 0 && lots.length) {
            const lot = lots[0];
            const take = Math.min(lot.qty, left);
            lot.qty -= take;
            left -= take;
            if (lot.qty <= 0) lots.shift();
            rt.exits.push({ exitPrice: f.price, contracts: take, pnl: share == null ? null : share * take });
          }
          rt.fills += 1;
          pos += sign * closable;
          remaining -= closable;
          if (pos === 0) finish();   // flat: the trade is done, any surplus opens a new one
        }
      }
    }
    // A position still open at the end of the file is not a trade yet.
    if (pos !== 0) rt = null;
  }

  return trades
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map((t, idx) => ({ ...t, _rowIndex: idx, _errors: [] }));
}
