import { useState } from "react";
import { f$ } from "../lib/calc";

export default function MonthlyGoal({ mPnl, goal, onSaveGoal }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(goal));

  const save = () => {
    const v = parseFloat(draft);
    const next = Number.isFinite(v) && v > 0 ? v : goal;
    onSaveGoal(next);
    setEditing(false);
  };

  const pct = Math.max(0, Math.min(100, (mPnl / goal) * 100));
  const reached = mPnl >= goal;
  const barColor = mPnl < 0 ? "var(--bad)" : reached ? "var(--good)" : "var(--accent)";

  return (
    <div className="sc" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span style={{ fontSize: 11, color: "var(--ink-muted)", textTransform: "uppercase", letterSpacing: ".06em", fontWeight: 600 }}>🎯 Monthly Goal</span>
        {editing ? (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span style={{ color: "var(--ink-muted)", fontSize: 13 }}>$</span>
            <input autoFocus className="inp" style={{ width: 110, padding: "6px 10px" }} type="number" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
            <button onClick={save} style={{ background: "var(--accent)", border: "none", borderRadius: 8, color: "var(--on-accent)", padding: "6px 12px", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
              Save
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              setDraft(String(goal));
              setEditing(true);
            }}
            style={{ background: "none", border: "1px solid var(--border)", borderRadius: 8, color: "var(--ink-muted)", padding: "5px 12px", cursor: "pointer", fontSize: 12 }}
          >
            Target: <b style={{ color: "var(--ink)" }}>${goal.toLocaleString()}</b> · edit
          </button>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
        <span style={{ fontSize: 24, fontWeight: 800, color: mPnl >= 0 ? "var(--good)" : "var(--bad)", fontVariantNumeric: "tabular-nums" }}>{f$(mPnl)}</span>
        <span style={{ fontSize: 13, color: reached ? "var(--good)" : "var(--ink-muted)", fontWeight: 600 }}>{reached ? "✓ Goal reached!" : `${Math.round(pct)}% of $${goal.toLocaleString()}`}</span>
      </div>

      <div style={{ height: 10, background: "var(--surface-3)", borderRadius: 6, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: barColor, borderRadius: 6, transition: "width .4s ease" }} />
      </div>
    </div>
  );
}
