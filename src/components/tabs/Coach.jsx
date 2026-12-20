import { useMemo, useState } from "react";
import { BP } from "../../lib/constants";
import { f$ } from "../../lib/calc";
import { askCoach, buildCoachStats } from "../../lib/coach";

const SEV = {
  high: { label: "דחוף", bg: "#fee2e2", border: "#dc2626", color: "#b91c1c" },
  medium: { label: "שווה תשומת לב", bg: "#fef3c7", border: "#d97706", color: "#b45309" },
  low: { label: "לידיעה", bg: "#e0f2fe", border: "#0284c7", color: "#0369a1" },
};

const card = { background: "#fff", border: "1px solid #dde1ec", borderRadius: 14, padding: "16px 18px", marginBottom: 12 };
const title = { fontSize: 10, color: "#64748b", marginBottom: 12, textTransform: "uppercase", letterSpacing: ".06em", fontWeight: 700 };
const num = (v) => (v >= 0 ? "#16a34a" : "#dc2626");

// One breakdown table — the same shape for hour, weekday, instrument, setup.
function Table({ heading, rows, keyLabel, note }) {
  if (!rows?.length) return null;
  return (
    <div style={card}>
      <div style={title}>{heading}</div>
      {note && <div style={{ fontSize: 10, color: "#94a3b8", marginBottom: 10, lineHeight: 1.5 }}>{note}</div>}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, minWidth: 320 }}>
          <thead>
            <tr style={{ color: "#94a3b8", fontSize: 9, textTransform: "uppercase" }}>
              <th style={{ textAlign: "right", padding: "4px 6px" }}>{keyLabel}</th>
              <th style={{ textAlign: "center", padding: "4px 6px" }}>עסקאות</th>
              <th style={{ textAlign: "center", padding: "4px 6px" }}>אחוז הצלחה</th>
              <th style={{ textAlign: "center", padding: "4px 6px" }}>לעסקה</th>
              <th style={{ textAlign: "left", padding: "4px 6px" }}>סה״כ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} style={{ borderTop: "1px solid #f1f5f9" }}>
                <td style={{ padding: "7px 6px", fontWeight: 600, color: "#0f172a" }}>{r.key}</td>
                <td style={{ padding: "7px 6px", textAlign: "center", color: "#64748b" }}>{r.trades}</td>
                <td style={{ padding: "7px 6px", textAlign: "center", color: "#64748b" }}>{r.winRate}%</td>
                <td style={{ padding: "7px 6px", textAlign: "center", color: num(r.expectancy), fontWeight: 600 }}>{f$(r.expectancy)}</td>
                <td style={{ padding: "7px 6px", textAlign: "left", color: num(r.net), fontWeight: 700 }}>{f$(r.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Coach({ trades }) {
  const stats = useMemo(() => buildCoachStats(trades), [trades]);
  const [insights, setInsights] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await askCoach(trades);
      setInsights(r.insights);
    } catch (e) {
      setErr(String(e.message || e));
    }
    setBusy(false);
  };

  if (!stats) {
    return (
      <div dir="rtl" style={card}>
        <div style={{ fontSize: 12, color: "#64748b" }}>עדיין אין עסקאות ביומן לנתח.</div>
      </div>
    );
  }

  const o = stats.overall;
  const al = stats.afterLoss;

  return (
    <div dir="rtl">
      <div style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontFamily: "'Syne',sans-serif", fontSize: 15, fontWeight: 800, color: "#0f172a" }}>🧠 מאמן AI</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 3, lineHeight: 1.5 }}>
            כל המספרים בעמוד מחושבים מהעסקאות שלך. ה-AI רק מפרש אותם — הוא לא מחשב ולא ממציא.
          </div>
        </div>
        <button onClick={run} disabled={busy} style={{ ...BP, padding: "9px 18px", fontSize: 12 }}>
          {busy ? "מנתח…" : "נתח את המסחר שלי"}
        </button>
      </div>

      {err && (
        <div style={{ ...card, borderColor: "#dc2626", background: "#fef2f2" }}>
          <div style={{ fontSize: 11, color: "#b91c1c", lineHeight: 1.6 }}>{err}</div>
        </div>
      )}

      {insights?.map((ins, i) => {
        const s = SEV[ins.severity] || SEV.low;
        return (
          <div key={i} style={{ ...card, borderRight: `3px solid ${s.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>{ins.title}</span>
              <span style={{ fontSize: 9, padding: "2px 7px", borderRadius: 5, background: s.bg, color: s.color, border: `1px solid ${s.border}44` }}>{s.label}</span>
            </div>
            <div style={{ fontSize: 12, color: "#3c3f52", lineHeight: 1.7, marginBottom: 8 }}>{ins.finding}</div>
            <div style={{ fontSize: 12, color: "#0f172a", lineHeight: 1.7, background: "#f8fafc", borderRadius: 8, padding: "9px 11px" }}>
              <strong>מה לעשות:</strong> {ins.action}
            </div>
          </div>
        );
      })}

      <div style={card}>
        <div style={title}>תמונת מצב · {stats.period.from} — {stats.period.to}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
          {[
            ["עסקאות", o.trades, "#0f172a"],
            ["אחוז הצלחה", `${o.winRate}%`, "#5b52e0"],
            ["תוחלת לעסקה", f$(o.expectancy), num(o.expectancy)],
            ["סה״כ", f$(o.net), num(o.net)],
            ["רווח ממוצע", f$(o.avgWin), "#16a34a"],
            ["הפסד ממוצע", `-$${o.avgLoss.toFixed(2)}`, "#dc2626"],
            ["Profit Factor", o.profitFactor ?? "—", "#d97706"],
            ["ימי מסחר", stats.tradingDays, "#0f172a"],
          ].map(([k, v, c]) => (
            <div key={k} style={{ background: "#f8fafc", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 9, color: "#94a3b8", marginBottom: 4 }}>{k}</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: c }}>{v}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: "#64748b", marginTop: 12, lineHeight: 1.7 }}>
          היום הטוב: <strong style={{ color: "#16a34a" }}>{stats.bestDay?.date} ({f$(stats.bestDay?.net || 0)})</strong> ·
          {" "}היום הגרוע: <strong style={{ color: "#dc2626" }}>{stats.worstDay?.date} ({f$(stats.worstDay?.net || 0)})</strong> ·
          {" "}רצף נצחונות: <strong>{stats.bestWinStreak}</strong> · רצף הפסדים: <strong>{stats.worstLossStreak}</strong>
        </div>
      </div>

      {al.trades > 0 && (
        <div style={{ ...card, borderRight: `3px solid ${al.net < 0 ? "#dc2626" : "#16a34a"}` }}>
          <div style={title}>עסקאות מיד אחרי הפסד</div>
          <div style={{ fontSize: 11, color: "#64748b", marginBottom: 10, lineHeight: 1.6 }}>
            עסקאות שנפתחו תוך {al.windowMin} דקות מהפסד, באותו יום. זה המקום שבו revenge trading מופיע בנתונים.
          </div>
          <div style={{ fontSize: 12, color: "#3c3f52", lineHeight: 1.8 }}>
            <strong>{al.trades}</strong> עסקאות · אחוז הצלחה <strong>{al.winRate}%</strong> (לעומת {o.winRate}% בכלל) ·
            {" "}תוחלת <strong style={{ color: num(al.expectancy) }}>{f$(al.expectancy)}</strong> לעסקה ·
            {" "}סה״כ <strong style={{ color: num(al.net) }}>{f$(al.net)}</strong>
          </div>
        </div>
      )}

      {stats.byTradesPerDay.length > 1 && (
        <Table
          heading="לפי כמות עסקאות ביום"
          keyLabel="עסקאות ביום"
          note="אם התוחלת צונחת ככל שיש יותר עסקאות ביום — זה אוברטרייד."
          rows={stats.byTradesPerDay}
        />
      )}

      <Table heading="לפי שעת כניסה" keyLabel="שעה" rows={stats.byHour} />
      <Table heading="לפי יום בשבוע" keyLabel="יום" rows={stats.byDayOfWeek} />
      <Table heading="לפי מכשיר" keyLabel="מכשיר" rows={stats.byInstrument} />
      <Table heading="לפי כיוון" keyLabel="כיוון" rows={stats.byDirection} />
      <Table heading="לפי סטאפ" keyLabel="סטאפ" note="לפי התגית הראשונה של כל עסקה." rows={stats.bySetup} />
    </div>
  );
}
