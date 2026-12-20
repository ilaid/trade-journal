import { f$, tPnL, avg } from "../../lib/calc";
import { MONTH_NAMES, DAYS } from "../../lib/constants";
import { winLossStats } from "../charts/chartUtils";

export default function Analytics({ trades, totalAll, winRate, grossW, grossL, byDay, byWeek, byMonth, setCalYear, setCalMonth, setTab }) {
  const byYear = trades.reduce((acc, t) => {
    const y = t.date.slice(0, 4);
    if (!acc[y]) acc[y] = { pnl: 0, wins: 0, losses: 0, trades: 0, grossW: 0, grossL: 0 };
    const p = tPnL(t);
    acc[y].pnl += p;
    acc[y].trades++;
    if (p > 0) {
      acc[y].wins++;
      acc[y].grossW += p;
    } else if (p < 0) {
      acc[y].losses++;
      acc[y].grossL += Math.abs(p);
    }
    return acc;
  }, {});

  // ── Key statistics (all-time) ──
  const pnls = trades.map(tPnL);
  const total = trades.length;
  const winsArr = pnls.filter((p) => p > 0);
  const lossArr = pnls.filter((p) => p < 0);
  const avgWin = winsArr.length ? winsArr.reduce((a, b) => a + b, 0) / winsArr.length : 0;
  const avgLoss = lossArr.length ? Math.abs(lossArr.reduce((a, b) => a + b, 0) / lossArr.length) : 0;
  const expectancy = total ? (winsArr.length / total) * avgWin - (lossArr.length / total) * avgLoss : 0;
  const largestWin = pnls.length ? Math.max(...pnls, 0) : 0;
  const largestLoss = pnls.length ? Math.min(...pnls, 0) : 0;
  const payoff = avgLoss > 0 ? (avgWin / avgLoss).toFixed(2) : "—";
  const rrTrades = trades.filter((t) => t.rr);
  const avgRR = rrTrades.length ? (rrTrades.reduce((s, t) => s + (t.rr || 0), 0) / rrTrades.length).toFixed(2) : "—";
  const dowPnl = {};
  trades.forEach((t) => {
    const d = new Date(t.date + "T00:00:00").getDay();
    dowPnl[d] = (dowPnl[d] || 0) + tPnL(t);
  });
  const dowEntries = Object.entries(dowPnl);
  const bestDow = dowEntries.length ? dowEntries.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  const worstDow = dowEntries.length ? dowEntries.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
  const { maxWin, maxLoss } = winLossStats(trades);

  const keyStats = [
    { l: "Expectancy / trade", v: total ? f$(expectancy) : "—", c: expectancy >= 0 ? "var(--good)" : "var(--bad)" },
    { l: "Avg Win", v: winsArr.length ? `+$${avgWin.toFixed(0)}` : "—", c: "var(--good)" },
    { l: "Avg Loss", v: lossArr.length ? `-$${avgLoss.toFixed(0)}` : "—", c: "var(--bad)" },
    { l: "Payoff Ratio", v: payoff, c: "var(--accent)" },
    { l: "Avg R:R", v: avgRR === "—" ? "—" : `1:${avgRR}`, c: "var(--accent-2)" },
    { l: "Largest Win", v: largestWin > 0 ? `+$${largestWin.toFixed(0)}` : "—", c: "var(--good)" },
    { l: "Largest Loss", v: largestLoss < 0 ? `-$${Math.abs(largestLoss).toFixed(0)}` : "—", c: "var(--bad)" },
    { l: "Best Weekday", v: bestDow ? DAYS[bestDow[0]] : "—", c: "var(--good)" },
    { l: "Worst Weekday", v: worstDow ? DAYS[worstDow[0]] : "—", c: "var(--bad)" },
    { l: "Max Win Streak", v: `${maxWin}W`, c: "var(--good)" },
    { l: "Max Loss Streak", v: `${maxLoss}L`, c: "var(--bad)" },
    { l: "Total Trades", v: total, c: "var(--ink)" },
  ];

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 14 }}>
        {[
          { l: "Total P&L", v: f$(totalAll), c: totalAll >= 0 ? "var(--good)" : "var(--bad)" },
          { l: "Win Rate", v: `${winRate}%`, c: "var(--accent)" },
          { l: "Gross Profit", v: `+$${grossW.toFixed(0)}`, c: "var(--good)" },
          { l: "Gross Loss", v: `-$${grossL.toFixed(0)}`, c: "var(--bad)" },
        ].map((s) => (
          <div key={s.l} className="sc" style={{ textAlign: "center", padding: "12px 8px" }}>
            <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 4, textTransform: "uppercase" }}>{s.l}</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: s.c }}>{s.v}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 14 }}>
        {[
          { l: "Avg Daily", v: `$${avg(byDay || {})}`, c: parseFloat(avg(byDay || {})) >= 0 ? "var(--good)" : "var(--bad)" },
          { l: "Avg Weekly", v: `$${avg(byWeek || {})}`, c: parseFloat(avg(byWeek || {})) >= 0 ? "var(--good)" : "var(--bad)" },
          { l: "Avg Monthly", v: `$${avg(byMonth || {})}`, c: parseFloat(avg(byMonth || {})) >= 0 ? "var(--good)" : "var(--bad)" },
        ].map((s) => (
          <div key={s.l} className="sc" style={{ textAlign: "center", padding: "12px 8px" }}>
            <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 4, textTransform: "uppercase" }}>{s.l}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: s.c }}>{s.v}</div>
          </div>
        ))}
      </div>

      <div className="sc" style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 12, textTransform: "uppercase", letterSpacing: ".06em", fontWeight: 600 }}>Key Statistics</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
          {keyStats.map((s) => (
            <div key={s.l} style={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px" }}>
              <div style={{ fontSize: 10, color: "var(--ink-muted)", marginBottom: 4 }}>{s.l}</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: s.c, fontVariantNumeric: "tabular-nums" }}>{s.v}</div>
            </div>
          ))}
        </div>
      </div>

      {Object.keys(byYear).length > 0 && (
        <div className="sc" style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 12, textTransform: "uppercase" }}>Yearly Performance</div>
          {Object.entries(byYear)
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([year, y]) => {
              const yWr = y.trades ? Math.round((y.wins / y.trades) * 100) : 0;
              const yPf = y.grossL > 0 ? (y.grossW / y.grossL).toFixed(2) : "—";
              return (
                <div key={year} style={{ marginBottom: 8 }}>
                  <div
                    style={{ background: "var(--surface-3)", borderRadius: 10, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                    onClick={(e) => {
                      const next = e.currentTarget.nextSibling;
                      next.style.display = next.style.display === "none" ? "block" : "none";
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ fontFamily: "'Syne',sans-serif", fontSize: 15, fontWeight: 800, color: "var(--ink)" }}>{year}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                        {y.trades} trades · {yWr}% WR · PF {yPf}
                      </span>
                    </div>
                    <span style={{ fontSize: 17, fontWeight: 700, color: y.pnl >= 0 ? "var(--good)" : "var(--bad)" }}>{f$(y.pnl)}</span>
                  </div>
                  <div style={{ display: "none", background: "var(--surface-2)", borderRadius: 10, padding: "12px 16px", border: "1px solid var(--border)", marginTop: 2 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(6,1fr)", gap: 3 }}>
                      {Array.from({ length: 12 }, (_, mi) => {
                        const mk2 = `${year}-${String(mi + 1).padStart(2, "0")}`;
                        const mTs = trades.filter((t) => t.date.startsWith(mk2));
                        const mP = mTs.reduce((s, t) => s + tPnL(t), 0);
                        return (
                          <div
                            key={mi}
                            onClick={() => {
                              setCalYear(parseInt(year));
                              setCalMonth(mi);
                              setTab("dashboard");
                            }}
                            style={{ borderRadius: 5, padding: "5px 3px", textAlign: "center", cursor: "pointer", background: mTs.length > 0 ? (mP >= 0 ? "rgba(22,163,74,.13)" : "rgba(220,38,38,.13)") : "var(--surface-3)", border: `1px solid ${mTs.length > 0 ? (mP >= 0 ? "rgba(22,163,74,.3)" : "rgba(220,38,38,.3)") : "var(--border)"}` }}
                          >
                            <div style={{ fontSize: 9, color: "var(--ink-muted)" }}>{MONTH_NAMES[mi].slice(0, 3)}</div>
                            {mTs.length > 0 ? (
                              <div style={{ fontSize: 9, color: mP >= 0 ? "var(--good)" : "var(--bad)", fontWeight: 600 }}>
                                {mP >= 0 ? "+" : "-"}${Math.abs(mP).toFixed(0)}
                              </div>
                            ) : (
                              <div style={{ fontSize: 9, color: "var(--border)" }}>—</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      <div className="sc" style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 10, textTransform: "uppercase" }}>Monthly P&L</div>
        {Object.keys(byMonth).length === 0 ? (
          <div style={{ color: "var(--faint)", fontSize: 12 }}>No data</div>
        ) : (
          Object.entries(byMonth)
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([k, v]) => {
              const mTs = trades.filter((t) => t.date.startsWith(k));
              return (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, paddingBottom: 8, borderBottom: "1px solid var(--surface-3)" }}>
                  <div>
                    <span style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>{k}</span>
                    <span style={{ fontSize: 11, color: "var(--faint)", marginLeft: 10 }}>{mTs.length} trades</span>
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: v >= 0 ? "var(--good)" : "var(--bad)" }}>{f$(v)}</span>
                </div>
              );
            })
        )}
      </div>

      <div className="sc">
        <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 10, textTransform: "uppercase" }}>Mistake Frequency</div>
        {["Over-leveraged", "Moved SL", "Chased entry", "Ignored plan", "Exited early", "Held too long", "Revenge trade"].map((m) => {
          const c = trades.filter((t) => (t.mistakes || []).includes(m)).length;
          return (
            <div key={m} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 7 }}>
              <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>{m}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ height: 4, width: 80, background: "var(--surface-3)", borderRadius: 2, overflow: "hidden" }}>
                  <div style={{ height: "100%", background: "var(--bad)", borderRadius: 2, width: `${trades.length ? Math.min(100, (c / trades.length) * 100) : 0}%` }} />
                </div>
                <span style={{ fontSize: 11, color: "var(--ink-muted)", minWidth: 16, textAlign: "right" }}>{c}</span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
