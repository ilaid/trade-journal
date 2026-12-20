import { useMemo, useState } from "react";
import { BP } from "../../lib/constants";
import { f$ } from "../../lib/calc";
import { askCoach, buildCoachStats } from "../../lib/coach";
import { disciplineSummary } from "../../lib/rules";
import { alpha } from "../../lib/color";

const SEV = {
  high: { label: "דחוף", bg: "var(--bad-soft)", border: "var(--bad)", color: "var(--bad)" },
  medium: { label: "שווה תשומת לב", bg: "var(--warn-soft)", border: "var(--warn)", color: "var(--warn-ink)" },
  low: { label: "לידיעה", bg: "var(--info-soft)", border: "var(--info)", color: "var(--info-ink)" },
};

const card = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: "16px 18px", marginBottom: 12 };
const title = { fontSize: 10, color: "var(--ink-muted)", marginBottom: 12, textTransform: "uppercase", letterSpacing: ".06em", fontWeight: 700 };
const num = (v) => (v >= 0 ? "var(--good)" : "var(--bad)");

// One breakdown table — the same shape for hour, weekday, instrument, setup.
function Table({ heading, rows, keyLabel, note }) {
  if (!rows?.length) return null;
  return (
    <div style={card}>
      <div style={title}>{heading}</div>
      {note && <div style={{ fontSize: 10, color: "var(--faint)", marginBottom: 10, lineHeight: 1.5 }}>{note}</div>}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, minWidth: 320 }}>
          <thead>
            <tr style={{ color: "var(--faint)", fontSize: 9, textTransform: "uppercase" }}>
              <th style={{ textAlign: "right", padding: "4px 6px" }}>{keyLabel}</th>
              <th style={{ textAlign: "center", padding: "4px 6px" }}>עסקאות</th>
              <th style={{ textAlign: "center", padding: "4px 6px" }}>אחוז הצלחה</th>
              <th style={{ textAlign: "center", padding: "4px 6px" }}>לעסקה</th>
              <th style={{ textAlign: "left", padding: "4px 6px" }}>סה״כ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} style={{ borderTop: "1px solid var(--surface-3)" }}>
                <td style={{ padding: "7px 6px", fontWeight: 600, color: "var(--ink)" }}>{r.key}</td>
                <td style={{ padding: "7px 6px", textAlign: "center", color: "var(--ink-muted)" }}>{r.trades}</td>
                <td style={{ padding: "7px 6px", textAlign: "center", color: "var(--ink-muted)" }}>{r.winRate}%</td>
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

export default function Coach({ trades, accounts = [], CT, todayKey }) {
  const stats = useMemo(() => buildCoachStats(trades), [trades]);
  const discipline = useMemo(() => disciplineSummary(accounts, trades, { CT, todayKey }), [accounts, trades, CT, todayKey]);
  const [insights, setInsights] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await askCoach(trades, discipline);
      setInsights(r.insights);
    } catch (e) {
      setErr(String(e.message || e));
    }
    setBusy(false);
  };

  if (!stats) {
    return (
      <div dir="rtl" style={card}>
        <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>עדיין אין עסקאות ביומן לנתח.</div>
      </div>
    );
  }

  const o = stats.overall;
  const al = stats.afterLoss;

  return (
    <div dir="rtl">
      <div style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontFamily: "'Syne',sans-serif", fontSize: 15, fontWeight: 800, color: "var(--ink)" }}>🧠 מאמן AI</div>
          <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 3, lineHeight: 1.5 }}>
            כל המספרים בעמוד מחושבים מהעסקאות שלך. ה-AI רק מפרש אותם — הוא לא מחשב ולא ממציא.
          </div>
        </div>
        <button onClick={run} disabled={busy} style={{ ...BP, padding: "9px 18px", fontSize: 12 }}>
          {busy ? "מנתח…" : "נתח את המסחר שלי"}
        </button>
      </div>

      <Discipline d={discipline} />

      {err && (
        <div style={{ ...card, borderColor: "var(--bad)", background: "var(--bad-soft)" }}>
          <div style={{ fontSize: 11, color: "var(--bad)", lineHeight: 1.6 }}>{err}</div>
        </div>
      )}

      {insights?.map((ins, i) => {
        const s = SEV[ins.severity] || SEV.low;
        return (
          <div key={i} style={{ ...card, borderRight: `3px solid ${s.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>{ins.title}</span>
              <span style={{ fontSize: 9, padding: "2px 7px", borderRadius: 5, background: s.bg, color: s.color, border: `1px solid ${alpha(s.border, 27)}` }}>{s.label}</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.7, marginBottom: 8 }}>{ins.finding}</div>
            <div style={{ fontSize: 12, color: "var(--ink)", lineHeight: 1.7, background: "var(--surface-2)", borderRadius: 8, padding: "9px 11px" }}>
              <strong>מה לעשות:</strong> {ins.action}
            </div>
          </div>
        );
      })}

      <div style={card}>
        <div style={title}>תמונת מצב · {stats.period.from} — {stats.period.to}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
          {[
            ["עסקאות", o.trades, "var(--ink)"],
            ["אחוז הצלחה", `${o.winRate}%`, "var(--accent)"],
            ["תוחלת לעסקה", f$(o.expectancy), num(o.expectancy)],
            ["סה״כ", f$(o.net), num(o.net)],
            ["רווח ממוצע", f$(o.avgWin), "var(--good)"],
            ["הפסד ממוצע", `-$${o.avgLoss.toFixed(2)}`, "var(--bad)"],
            ["Profit Factor", o.profitFactor ?? "—", "var(--warn)"],
            ["ימי מסחר", stats.tradingDays, "var(--ink)"],
          ].map(([k, v, c]) => (
            <div key={k} style={{ background: "var(--surface-2)", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 9, color: "var(--faint)", marginBottom: 4 }}>{k}</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: c }}>{v}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 12, lineHeight: 1.7 }}>
          היום הטוב: <strong style={{ color: "var(--good)" }}>{stats.bestDay?.date} ({f$(stats.bestDay?.net || 0)})</strong> ·
          {" "}היום הגרוע: <strong style={{ color: "var(--bad)" }}>{stats.worstDay?.date} ({f$(stats.worstDay?.net || 0)})</strong> ·
          {" "}רצף נצחונות: <strong>{stats.bestWinStreak}</strong> · רצף הפסדים: <strong>{stats.worstLossStreak}</strong>
        </div>
      </div>

      {al.trades > 0 && (
        <div style={{ ...card, borderRight: `3px solid ${al.net < 0 ? "var(--bad)" : "var(--good)"}` }}>
          <div style={title}>עסקאות מיד אחרי הפסד</div>
          <div style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 10, lineHeight: 1.6 }}>
            עסקאות שנפתחו תוך {al.windowMin} דקות מהפסד, באותו יום. זה המקום שבו revenge trading מופיע בנתונים.
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.8 }}>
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

// How often the trader kept the rules they set for themselves. Separate from
// profit on purpose: a profitable week of broken rules is still a problem.
function Discipline({ d }) {
  if (!d) return null;
  const tone = d.cleanRate >= 90 ? "var(--good)" : d.cleanRate >= 70 ? "var(--warn)" : "var(--bad)";
  return (
    <div style={card}>
      <div style={title}>🛡️ דוח משמעת</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: d.byRule.length ? 12 : 0 }}>
        <div style={{ flex: "1 1 120px" }}>
          <div style={{ fontSize: 9, color: "var(--faint)", textTransform: "uppercase" }}>עסקאות לפי הכללים</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: tone, direction: "ltr", textAlign: "right" }}>{d.cleanRate}%</div>
        </div>
        <div style={{ flex: "1 1 120px" }}>
          <div style={{ fontSize: 9, color: "var(--faint)", textTransform: "uppercase" }}>עסקאות שחרגו</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "var(--ink)", direction: "ltr", textAlign: "right" }}>
            {d.dirtyTrades} / {d.totalTrades}
          </div>
        </div>
      </div>

      {d.byRule.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {d.byRule.map((r) => (
            <span key={r.ruleId} style={{ fontSize: 10, padding: "4px 9px", borderRadius: 6, background: "var(--bad-soft)", color: "var(--bad)", fontWeight: 600 }}>
              {r.label} · {r.count}
            </span>
          ))}
        </div>
      )}

      {d.recent.length > 0 && (
        <div style={{ borderTop: "1px solid var(--surface-3)", paddingTop: 10 }}>
          <div style={{ fontSize: 9, color: "var(--faint)", marginBottom: 6, textTransform: "uppercase" }}>חריגות אחרונות</div>
          {d.recent.map((v, i) => (
            <div key={`${v.tradeId}-${v.ruleId}-${i}`} style={{ fontSize: 11, color: "var(--ink-2)", lineHeight: 1.8 }}>
              <span style={{ color: "var(--faint)", direction: "ltr", display: "inline-block" }}>{v.date}</span> · <b>{v.label}</b> — {v.detail}
            </div>
          ))}
        </div>
      )}

      {d.byRule.length === 0 && (
        <div style={{ fontSize: 11, color: "var(--good)", lineHeight: 1.6 }}>לא נרשמה אף חריגה מהכללים שהגדרת. זה הישג, לא מובן מאליו.</div>
      )}
    </div>
  );
}
