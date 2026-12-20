import { tPnL, f$ } from "../lib/calc";
import { EVENTS } from "../lib/constants";
import { alpha } from "../lib/color";

export default function TRow({ trade, tags, instrumentMeta, onEdit, onDelete }) {
  const pnl = tPnL(trade);
  const instColor = instrumentMeta?.[trade.instrument]?.color || "var(--accent)";
  return (
    <div className="tr" onClick={() => onEdit(trade)}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, flex: 1, flexWrap: "wrap" }}>
        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: `${alpha(instColor, 13)}`, color: instColor }}>{trade.instrument}</span>
        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: trade.direction === "Long" ? "var(--good-soft)" : "var(--bad-soft)", color: trade.direction === "Long" ? "var(--good)" : "var(--bad)" }}>{trade.direction}</span>
        {trade.isHistorical && <span style={{ fontSize: 9, padding: "2px 5px", borderRadius: 3, background: "var(--warn-soft)", color: "var(--warn)", border: `1px solid ${alpha("var(--warn)", 33)}` }}>HIST</span>}
        <span style={{ fontSize: 10, color: "var(--faint)" }}>
          {trade.date} {trade.time}
        </span>
        <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>{trade.totalContracts}c</span>
        {trade.screenshotCount > 0 && (
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            📷 {trade.screenshotCount}
          </span>
        )}
        {(trade.tags || []).map((t) => {
          const tag = tags.find((x) => x.name === t);
          return (
            <span key={t} style={{ fontSize: 9, padding: "2px 5px", borderRadius: 3, border: `1px solid ${alpha(tag?.color || "var(--accent)", 33)}`, color: tag?.color || "var(--accent)" }}>
              {t}
            </span>
          );
        })}
        {(trade.events || []).map((eid) => {
          const ev = EVENTS.find((e) => e.id === eid);
          return ev ? (
            <span key={eid} style={{ fontSize: 9, padding: "2px 5px", borderRadius: 3, background: ev.bg, color: ev.color, border: `1px solid ${alpha(ev.color, 27)}` }}>
              {ev.label}
            </span>
          ) : null;
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {trade.rr && <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>1:{trade.rr}</span>}
        <span style={{ fontSize: 15, fontWeight: 700, color: pnl >= 0 ? "var(--good)" : "var(--bad)", minWidth: 76, textAlign: "right" }}>{f$(pnl)}</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete(trade.id);
          }}
          style={{ background: "none", border: "none", color: "var(--faint)", cursor: "pointer", fontSize: 13, padding: "4px 5px" }}
          onMouseOver={(e) => (e.target.style.color = "var(--bad)")}
          onMouseOut={(e) => (e.target.style.color = "var(--faint)")}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
