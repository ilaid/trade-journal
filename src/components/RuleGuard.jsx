import { useMemo } from "react";
import { evaluateRules, hasRules } from "../lib/rules";

// The self-imposed rules of the active account, checked against today's
// trading. Everything here is computed from the trades themselves — the card
// reports what happened, it does not predict or advise.
//
// It deliberately does not claim to stop anything: closing an open position
// needs order-placement rights at the broker, which the journal does not have.

const DOT = { ok: "var(--good)", near: "var(--warn)", breached: "var(--bad)" };
const WORD = { ok: "בגבול", near: "קרוב לגבול", breached: "חריגה" };

export default function RuleGuard({ account, trades, todayKey, CT, onManage }) {
  const result = useMemo(
    () => (account ? evaluateRules(account, (trades || []).filter((t) => t.accountId === account.id), { todayKey, CT }) : null),
    [account, trades, todayKey, CT]
  );

  if (!account) return null;

  if (!hasRules(account)) {
    return (
      <div className="sc" dir="rtl" style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, color: "var(--ink-muted)", lineHeight: 1.6 }}>
          🛡️ עוד לא הגדרת חוקים לתיק הזה. כמות חוזים, שעות מסחר, סיכון לעסקה וכמה עסקאות ביום — ואפשר לנעול אותם כך שלא תוכל להקל באמצע יום גרוע.
        </span>
        <button className="pill" onClick={onManage} style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>
          הגדר חוקים
        </button>
      </div>
    );
  }

  const breached = result.rules.filter((r) => r.state === "breached");
  const near = result.rules.filter((r) => r.state === "near");
  const tone = breached.length ? "breached" : near.length ? "near" : "ok";

  return (
    <div
      className="sc"
      dir="rtl"
      style={{
        marginBottom: 14,
        borderColor: tone === "ok" ? undefined : DOT[tone],
        background: tone === "breached" ? "var(--bad-soft)" : undefined,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 9, color: "var(--ink-muted)", textTransform: "uppercase", letterSpacing: ".06em" }}>🛡️ מגן המשמעת</span>
          {result.locked && (
            <span style={{ fontSize: 9, padding: "2px 7px", borderRadius: 5, background: "var(--accent-soft)", color: "var(--accent)", fontWeight: 700 }}>
              🔒 נעול עד {account.rules_locked_until}
            </span>
          )}
          {result.cleanRate != null && (
            <span style={{ fontSize: 9, padding: "2px 7px", borderRadius: 5, background: "var(--surface-3)", color: "var(--ink-muted)" }}>
              {result.cleanRate}% מהעסקאות ללא חריגה
            </span>
          )}
        </div>
        <button className="pill" onClick={onManage} style={{ fontSize: 10 }}>
          ערוך חוקים
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}>
        {result.rules.map((r) => (
          <div
            key={r.id}
            title={WORD[r.state]}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 10px",
              borderRadius: 9,
              background: "var(--surface-2)",
              border: `1px solid ${r.state === "ok" ? "var(--border)" : DOT[r.state]}`,
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: DOT[r.state], flexShrink: 0 }} />
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--ink)", flexShrink: 0 }}>{r.label}</span>
            <span style={{ fontSize: 10, color: r.state === "breached" ? "var(--bad)" : "var(--ink-muted)", textAlign: "left", flex: 1 }}>{r.text}</span>
          </div>
        ))}
      </div>

      {breached.length > 0 && (
        <div style={{ marginTop: 12, fontSize: 11, color: "var(--bad)", lineHeight: 1.7, fontWeight: 600 }}>
          חרגת היום מ־{breached.length} {breached.length === 1 ? "חוק" : "חוקים"}: {breached.map((r) => r.label).join(", ")}.
          <div style={{ fontWeight: 400, color: "var(--ink-2)", marginTop: 3 }}>
            החוקים האלה נכתבו על ידך כשהיית רגוע. היומן לא יכול לסגור לך פוזיציה — זה על אחריותך.
          </div>
        </div>
      )}
    </div>
  );
}
