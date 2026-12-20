import { useMemo, useState } from "react";
import TRow from "../TRow";
import { tPnL, f$ } from "../../lib/calc";
import { exportCSV } from "../../lib/csv";

const emptyFilters = { instrument: "", direction: "", tag: "", from: "", to: "", result: "", account: "" };

const SORTS = {
  "date-desc": { label: "תאריך — חדש לישן", cmp: (a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")) },
  "date-asc": { label: "תאריך — ישן לחדש", cmp: (a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")) },
  "pnl-desc": { label: "רווח — גבוה לנמוך", cmp: (a, b) => tPnL(b) - tPnL(a) },
  "pnl-asc": { label: "רווח — נמוך לגבוה", cmp: (a, b) => tPnL(a) - tPnL(b) },
};

// "Last 30 days" and friends, as from/to pairs the date filters already understand.
const iso = (d) => d.toISOString().slice(0, 10);
const PRESETS = [
  { label: "החודש", range: () => { const n = new Date(); return [iso(new Date(n.getFullYear(), n.getMonth(), 1)), iso(n)]; } },
  { label: "30 יום", range: () => { const n = new Date(); const s = new Date(n); s.setDate(s.getDate() - 29); return [iso(s), iso(n)]; } },
  { label: "השנה", range: () => { const n = new Date(); return [iso(new Date(n.getFullYear(), 0, 1)), iso(n)]; } },
];

export default function TradesList({ trades, tags, instrumentMeta, accounts, openEdit, deleteTrade }) {
  const [f, setF] = useState(emptyFilters);
  const [sort, setSort] = useState("date-desc");
  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  const active = Object.values(f).some((v) => v);

  const instruments = useMemo(() => Array.from(new Set(trades.map((t) => t.instrument).filter(Boolean))).sort(), [trades]);

  const filtered = useMemo(() => {
    const out = trades.filter((t) => {
      if (f.instrument && t.instrument !== f.instrument) return false;
      if (f.direction && t.direction !== f.direction) return false;
      if (f.tag && !(t.tags || []).includes(f.tag)) return false;
      if (f.account && String(t.accountId ?? "") !== f.account) return false;
      if (f.from && t.date < f.from) return false;
      if (f.to && t.date > f.to) return false;
      if (f.result === "win" && tPnL(t) <= 0) return false;
      if (f.result === "loss" && tPnL(t) >= 0) return false;
      return true;
    });
    return out.sort(SORTS[sort].cmp);
  }, [trades, f, sort]);

  // Summary of exactly what is on screen, so a filtered view reads as its own report.
  const sum = useMemo(() => {
    const pnls = filtered.map(tPnL);
    const wins = pnls.filter((p) => p > 0);
    const losses = pnls.filter((p) => p < 0);
    const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
    return {
      net: pnls.reduce((a, b) => a + b, 0),
      winRate: pnls.length ? Math.round((wins.length / pnls.length) * 100) : 0,
      avg: pnls.length ? pnls.reduce((a, b) => a + b, 0) / pnls.length : 0,
      // Undefined without a losing trade — showing "∞" beats showing a made-up number.
      pf: grossLoss ? (wins.reduce((a, b) => a + b, 0) / grossLoss).toFixed(2) : wins.length ? "∞" : "—",
    };
  }, [filtered]);

  const sel = { flex: "1 1 130px", minWidth: 120 };
  const stat = { flex: "1 1 90px", textAlign: "center" };
  const statLabel = { fontSize: 9, color: "var(--faint)", textTransform: "uppercase", letterSpacing: ".06em", fontWeight: 600, marginBottom: 3 };
  const statValue = { fontSize: 15, fontWeight: 800, fontVariantNumeric: "tabular-nums", direction: "ltr" };

  return (
    <>
      <div className="sc" dir="rtl" style={{ marginBottom: 12, padding: "14px 16px" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={sel}>
            <span className="fl">מכשיר</span>
            <select className="inp" value={f.instrument} onChange={(e) => set("instrument", e.target.value)}>
              <option value="">הכל</option>
              {instruments.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </div>
          <div style={sel}>
            <span className="fl">כיוון</span>
            <select className="inp" value={f.direction} onChange={(e) => set("direction", e.target.value)}>
              <option value="">הכל</option>
              <option value="Long">Long</option>
              <option value="Short">Short</option>
            </select>
          </div>
          <div style={sel}>
            <span className="fl">סטאפ</span>
            <select className="inp" value={f.tag} onChange={(e) => set("tag", e.target.value)}>
              <option value="">הכל</option>
              {tags.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          {accounts?.length > 1 && (
            <div style={sel}>
              <span className="fl">תיק</span>
              <select className="inp" value={f.account} onChange={(e) => set("account", e.target.value)}>
                <option value="">כל התיקים</option>
                {accounts.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div style={sel}>
            <span className="fl">תוצאה</span>
            <select className="inp" value={f.result} onChange={(e) => set("result", e.target.value)}>
              <option value="">הכל</option>
              <option value="win">רווח</option>
              <option value="loss">הפסד</option>
            </select>
          </div>
          <div style={sel}>
            <span className="fl">מתאריך</span>
            <input className="inp" type="date" value={f.from} onChange={(e) => set("from", e.target.value)} />
          </div>
          <div style={sel}>
            <span className="fl">עד תאריך</span>
            <input className="inp" type="date" value={f.to} onChange={(e) => set("to", e.target.value)} />
          </div>
          <div style={sel}>
            <span className="fl">מיון</span>
            <select className="inp" value={sort} onChange={(e) => setSort(e.target.value)}>
              {Object.entries(SORTS).map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10, alignItems: "center" }}>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              className="pill"
              onClick={() => {
                const [from, to] = p.range();
                setF((prev) => ({ ...prev, from, to }));
              }}
            >
              {p.label}
            </button>
          ))}
          {active && (
            <button className="pill" onClick={() => setF(emptyFilters)}>
              ✕ נקה מסננים
            </button>
          )}
          {filtered.length > 0 && (
            <button className="pill" onClick={() => exportCSV(filtered)} style={{ marginInlineStart: "auto" }}>
              ↓ ייצוא CSV ({filtered.length})
            </button>
          )}
        </div>
      </div>

      {filtered.length > 0 && (
        <div className="sc" dir="rtl" style={{ marginBottom: 12, padding: "12px 16px", display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div style={stat}>
            <div style={statLabel}>עסקאות</div>
            <div style={{ ...statValue, color: "var(--ink)" }}>
              {filtered.length}
              {active && <span style={{ fontSize: 10, color: "var(--faint)", fontWeight: 500 }}> / {trades.length}</span>}
            </div>
          </div>
          <div style={stat}>
            <div style={statLabel}>סה"כ</div>
            <div style={{ ...statValue, color: sum.net >= 0 ? "var(--good)" : "var(--bad)" }}>{f$(sum.net)}</div>
          </div>
          <div style={stat}>
            <div style={statLabel}>אחוז הצלחה</div>
            <div style={{ ...statValue, color: "var(--accent)" }}>{sum.winRate}%</div>
          </div>
          <div style={stat}>
            <div style={statLabel}>ממוצע לעסקה</div>
            <div style={{ ...statValue, color: sum.avg >= 0 ? "var(--good)" : "var(--bad)" }}>{f$(sum.avg)}</div>
          </div>
          <div style={stat}>
            <div style={statLabel}>Profit Factor</div>
            <div style={{ ...statValue, color: "var(--warn)" }}>{sum.pf}</div>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div dir="rtl" style={{ textAlign: "center", padding: "60px 0", color: "var(--faint)" }}>
          <div style={{ fontSize: 36 }}>📋</div>
          <div style={{ fontSize: 12, marginTop: 8 }}>{active ? "אין עסקאות שמתאימות למסננים האלה" : "אין עדיין עסקאות"}</div>
        </div>
      ) : (
        filtered.map((t) => <TRow key={t.id} trade={t} tags={tags} instrumentMeta={instrumentMeta} onEdit={openEdit} onDelete={deleteTrade} />)
      )}
    </>
  );
}
