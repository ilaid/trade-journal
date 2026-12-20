import { useState, useMemo } from "react";
import { f$ } from "../lib/calc";
import { DIRS, EMO, MIS, EVENTS, BP, BS } from "../lib/constants";
import { extractTradeFromImage } from "../lib/vision";
import { resolveSymbol, pickContract } from "../lib/instruments";
import ScreenshotUploader from "./ScreenshotUploader";
import { alpha } from "../lib/color";
import { tradeViolations } from "../lib/rules";

export default function TradeModal({
  form, set, step, setStep, editId, closing,
  addExit, updateExit, removeExit, contractsOk, usedContracts,
  toggleEvent, toggleTag, toggleMistake,
  tags, CT, INST, totalPnL_form, onClose, onSave, accounts = [], journalTrades = [], saveError = "",
}) {
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState(null); // {kind:'ok'|'err', text}

  const applyExtracted = (f) => {
    if (f.date) set("date", f.date);
    if (f.time) set("time", f.time);
    if (f.direction === "Long" || f.direction === "Short") set("direction", f.direction);
    if (f.entry != null) set("entryPrice", String(f.entry));
    if (f.stop != null) set("sl", String(f.stop));
    if (f.target != null) set("tp", String(f.target));
    if (f.exit != null) updateExit(0, "exitPrice", String(f.exit));
    if (f.symbol) {
      const hit = resolveSymbol(f.symbol, INST);
      if (hit) {
        set("instrument", hit.instrument);
        const chosen = pickContract(CT, hit.instrument, hit.micro);
        if (chosen) set("contractTypeId", chosen.id);
      }
    }
  };

  const onAiFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAiBusy(true);
    setAiMsg(null);
    try {
      const f = await extractTradeFromImage(file);
      applyExtracted(f);
      setAiMsg({ kind: "ok", text: "מולא מהתמונה. בדוק את השדות והוסף כמות חוזים." });
    } catch (er) {
      setAiMsg({ kind: "err", text: er.message || "לא הצלחתי לקרוא את התמונה" });
    }
    setAiBusy(false);
  };

  return (
    <div className={`overlay${closing ? " cl" : ""}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mbox">
        <div style={{ padding: "20px 24px 0", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontFamily: "'Syne',sans-serif", fontSize: 17, fontWeight: 800, color: "var(--ink)" }}>{editId ? "Edit Trade" : form.isHistorical ? "⏪ Backtest" : "Post-Trade Reflection"}</div>
            <div style={{ fontSize: 10, color: "var(--faint)", marginTop: 2 }}>Step {step} of 4</div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--faint)", cursor: "pointer", fontSize: 22, lineHeight: 1 }}>
            ×
          </button>
        </div>
        <div style={{ height: 2, background: "var(--border)", margin: "12px 24px 18px" }}>
          <div style={{ height: "100%", background: "linear-gradient(90deg,var(--accent),var(--accent-2))", width: `${(step / 4) * 100}%`, borderRadius: 1, transition: "width .4s" }} />
        </div>
        <div style={{ padding: "0 24px 24px" }}>
          {step === 1 && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: aiBusy ? "var(--faint)" : "var(--accent)", cursor: aiBusy ? "default" : "pointer", border: "1px dashed var(--accent)", borderRadius: 8, padding: "8px 14px", background: "var(--accent-soft)" }}>
                  {aiBusy ? "קורא את התמונה…" : "📷 מלא מתמונה"}
                  <input type="file" accept="image/*" onChange={onAiFile} disabled={aiBusy} style={{ display: "none" }} />
                </label>
                {aiMsg && <span style={{ fontSize: 11, color: aiMsg.kind === "ok" ? "var(--good)" : "var(--bad)" }}>{aiMsg.text}</span>}
              </div>
              <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 12, textTransform: "uppercase" }}>Trade Details</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                <div>
                  <span className="fl">Date</span>
                  <input className="inp" type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
                </div>
                <div>
                  <span className="fl">Time</span>
                  <input className="inp" type="time" value={form.time} onChange={(e) => set("time", e.target.value)} />
                </div>
              </div>
              {accounts.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <span className="fl">Account</span>
                  <select className="inp" value={form.accountId ?? ""} onChange={(e) => set("accountId", e.target.value ? Number(e.target.value) : null)}>
                    <option value="">— ללא תיק —</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {INST.map((i) => (
                  <button
                    key={i}
                    className={`pill${form.instrument === i ? " on" : ""}`}
                    onClick={() => {
                      set("instrument", i);
                      set("contractTypeId", (CT[i] || [])[0]?.id || "");
                    }}
                  >
                    {i}
                  </button>
                ))}
                <div style={{ width: 1, background: "var(--border)", margin: "0 3px" }} />
                {(CT[form.instrument] || []).map((ct) => (
                  <button key={ct.id} className={`pill${form.contractTypeId === ct.id ? " on" : ""}`} onClick={() => set("contractTypeId", ct.id)}>
                    {ct.label}
                    <span style={{ fontSize: 9, color: "var(--ink-muted)", marginLeft: 3 }}>${ct.tv}/tick</span>
                  </button>
                ))}
                <div style={{ width: 1, background: "var(--border)", margin: "0 3px" }} />
                {DIRS.map((d) => (
                  <button key={d} className={`pill${form.direction === d ? (d === "Long" ? " g" : " r") : ""}`} onClick={() => set("direction", d)}>
                    {d}
                  </button>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                <div>
                  <span className="fl">Entry Price</span>
                  <input className="inp" type="number" step="0.25" value={form.entryPrice} onChange={(e) => set("entryPrice", e.target.value)} placeholder="5000.00" />
                </div>
                <div>
                  <span className="fl">Total Contracts</span>
                  <input className="inp" type="number" min="1" value={form.totalContracts} onChange={(e) => set("totalContracts", e.target.value)} />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                <div>
                  <span className="fl">Stop Loss</span>
                  <input className="inp" type="number" step="0.25" value={form.sl} onChange={(e) => set("sl", e.target.value)} placeholder="0.00" />
                </div>
                <div>
                  <span className="fl">Take Profit</span>
                  <input className="inp" type="number" step="0.25" value={form.tp} onChange={(e) => set("tp", e.target.value)} placeholder="0.00" />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 7 }}>
                  <span className="fl" style={{ marginBottom: 0 }}>
                    Exits {form.exits.length > 1 && <span style={{ color: "var(--accent-2)" }}>({form.exits.length} partial)</span>}
                  </span>
                  <button onClick={addExit} style={{ background: "none", border: "1px solid var(--border)", borderRadius: 5, color: "var(--ink-muted)", cursor: "pointer", fontSize: 11, padding: "3px 10px", fontFamily: "'Inter',system-ui,sans-serif" }}>
                    + Split
                  </button>
                </div>
                {form.exits.map((ex, i) => (
                  <div key={ex.id} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 30px", gap: 8, alignItems: "end", marginBottom: 7 }}>
                    <div>
                      {i === 0 && <span className="fl">Exit Price</span>}
                      <input className="inp" type="number" step="0.25" value={ex.exitPrice} onChange={(e) => updateExit(i, "exitPrice", e.target.value)} placeholder="5010.00" />
                    </div>
                    <div>
                      {i === 0 && <span className="fl">Contracts</span>}
                      {/* Left blank on a single exit, the whole position is
                          closed — the placeholder says which number that is. */}
                      <input
                        className="inp"
                        type="number"
                        min="1"
                        value={ex.contracts}
                        onChange={(e) => updateExit(i, "contracts", e.target.value)}
                        placeholder={form.exits.length === 1 ? form.totalContracts || "1" : "1"}
                      />
                    </div>
                    <div style={{ paddingTop: i === 0 ? 18 : 0 }}>
                      {form.exits.length > 1 && (
                        <button onClick={() => removeExit(i)} style={{ background: "none", border: "none", color: "var(--faint)", cursor: "pointer", fontSize: 14, padding: "7px 2px" }}>
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!contractsOk && form.exits.length > 1 && (
                  <div style={{ fontSize: 10, color: "var(--warn)" }}>
                    ⚠ Exits ({usedContracts}) ≠ Total ({form.totalContracts})
                  </div>
                )}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                {[
                  { l: "P&L", v: totalPnL_form !== 0 ? f$(totalPnL_form) : "—", c: totalPnL_form === 0 ? "var(--faint)" : totalPnL_form > 0 ? "var(--good)" : "var(--bad)" },
                  { l: "R:R", v: form.rr !== null ? `1:${form.rr}` : "—", c: form.rr === null ? "var(--faint)" : form.rr >= 1 ? "var(--good)" : "var(--bad)" },
                ].map((s) => (
                  <div key={s.l} style={{ background: "var(--surface-3)", border: `1px solid ${alpha(s.c, 20)}`, borderRadius: 10, padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>{s.l}</span>
                    <span style={{ fontSize: 17, fontWeight: 700, color: s.c }}>{s.v}</span>
                  </div>
                ))}
              </div>
              <div style={{ marginBottom: 12 }}>
                <span className="fl" style={{ marginBottom: 7 }}>
                  Economic Events
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {EVENTS.map((ev) => (
                    <button
                      key={ev.id}
                      onClick={() => toggleEvent(ev.id)}
                      style={{ padding: "5px 10px", borderRadius: 5, cursor: "pointer", fontSize: 11, fontFamily: "'Inter',system-ui,sans-serif", border: `1px solid ${form.events.includes(ev.id) ? ev.color : "var(--border)"}`, background: form.events.includes(ev.id) ? ev.bg : "transparent", color: form.events.includes(ev.id) ? ev.color : "var(--ink-muted)" }}
                      title={ev.desc}
                    >
                      {ev.label}
                    </button>
                  ))}
                </div>
              </div>
              <span className="fl" style={{ marginBottom: 7 }}>
                Setup Tags
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {tags.map((tag) => (
                  <button
                    key={tag.id}
                    onClick={() => toggleTag(tag.name)}
                    style={{ padding: "5px 10px", borderRadius: 6, border: `1px solid ${form.tags.includes(tag.name) ? tag.color : "var(--border)"}`, background: form.tags.includes(tag.name) ? `${alpha(tag.color, 13)}` : "transparent", color: form.tags.includes(tag.name) ? tag.color : "var(--ink-muted)", cursor: "pointer", fontSize: 11, fontFamily: "'Inter',system-ui,sans-serif" }}
                  >
                    {tag.name}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 14, textTransform: "uppercase" }}>Psychology</div>
              {[
                { k: "emotion_before", l: "Before entry" },
                { k: "emotion_during", l: "During trade" },
              ].map((f) => (
                <div key={f.k} style={{ marginBottom: 14 }}>
                  <span className="fl">{f.l}</span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {EMO.map((e) => (
                      <button key={e} className={`pill${form[f.k] === e ? " on" : ""}`} onClick={() => set(f.k, e)}>
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div style={{ marginBottom: 14 }}>
                <span className="fl">Followed plan?</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className={`pill${form.followed_plan === true ? " g" : ""}`} onClick={() => set("followed_plan", true)}>
                    ✓ Yes
                  </button>
                  <button className={`pill${form.followed_plan === false ? " r" : ""}`} onClick={() => set("followed_plan", false)}>
                    ✗ No
                  </button>
                </div>
              </div>
              <span className="fl">Mistakes</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {MIS.map((m) => (
                  <button key={m} className={`pill${form.mistakes.includes(m) ? " r" : ""}`} onClick={() => toggleMistake(m)}>
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 14, textTransform: "uppercase" }}>Reflection</div>
              {[
                { k: "what_went_well", l: "✅ What went well?", p: "Execution, patience…" },
                { k: "what_to_improve", l: "📈 What to improve?", p: "Timing, sizing…" },
                { k: "notes", l: "📝 Notes", p: "Market context…" },
              ].map((f) => (
                <div key={f.k} style={{ marginBottom: 12 }}>
                  <span className="fl">{f.l}</span>
                  <textarea className="inp ta" value={form[f.k]} onChange={(e) => set(f.k, e.target.value)} placeholder={f.p} />
                </div>
              ))}
              {editId ? (
                <div style={{ marginTop: 16 }}>
                  <span className="fl">📷 Chart Screenshots</span>
                  <ScreenshotUploader tradeId={editId} />
                </div>
              ) : (
                <div style={{ marginTop: 16, fontSize: 11, color: "var(--faint)" }}>Save this trade first, then reopen it to attach chart screenshots.</div>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 12, textTransform: "uppercase" }}>Review & Save</div>
              <div style={{ background: "var(--surface-3)", borderRadius: 12, padding: 16, marginBottom: 12 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                  {[
                    ["Date/Time", `${form.date} ${form.time}`],
                    ["Instrument", form.instrument],
                    ["Contract", (CT[form.instrument] || []).find((c) => c.id === form.contractTypeId)?.label || ""],
                    ["Direction", form.direction],
                    ["Entry", form.entryPrice || "—"],
                    ["Contracts", form.totalContracts],
                    ["P&L", totalPnL_form !== 0 ? f$(totalPnL_form) : "—"],
                    ["R:R", form.rr !== null ? `1:${form.rr}` : "—"],
                  ].map(([l, v]) => (
                    <div key={l}>
                      <div style={{ fontSize: 9, color: "var(--ink-muted)" }}>{l}</div>
                      <div style={{ fontSize: 12, color: "var(--ink)", fontWeight: 500 }}>{v}</div>
                    </div>
                  ))}
                </div>
                {form.exits.filter((e) => e.exitPrice).length > 0 && (
                  <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, marginBottom: 10 }}>
                    <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 6 }}>EXITS</div>
                    {form.exits
                      .filter((e) => e.exitPrice)
                      .map((l, i) => (
                        <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
                          <span style={{ color: "var(--ink-muted)" }}>
                            Exit {i + 1}: @{l.exitPrice} × {l.contracts}c
                          </span>
                          <span style={{ color: (l.pnl || 0) >= 0 ? "var(--good)" : "var(--bad)", fontWeight: 600 }}>{f$(l.pnl || 0)}</span>
                        </div>
                      ))}
                  </div>
                )}
                {form.events.length > 0 && (
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", paddingTop: 8, borderTop: "1px solid var(--border)", marginBottom: 8 }}>
                    {form.events.map((eid) => {
                      const ev = EVENTS.find((e) => e.id === eid);
                      return ev ? (
                        <span key={eid} style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: ev.bg, color: ev.color, border: `1px solid ${alpha(ev.color, 27)}` }}>
                          {ev.label}
                        </span>
                      ) : null;
                    })}
                  </div>
                )}
                {form.tags.length > 0 && (
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", paddingTop: 8, borderTop: "1px solid var(--border)" }}>
                    {form.tags.map((t) => {
                      const tag = tags.find((x) => x.name === t);
                      return (
                        <span key={t} style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, border: `1px solid ${tag?.color || "var(--accent)"}`, color: tag?.color || "var(--accent)", background: `${alpha(tag?.color || "var(--accent)", 8)}` }}>
                          {t}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          <RuleWarning
            account={accounts.find((a) => a.id === form.accountId) || null}
            form={form}
            pnl={totalPnL_form}
            editId={editId}
            journalTrades={journalTrades}
            CT={CT}
          />

          {saveError && (
            <div
              dir="rtl"
              style={{ marginTop: 14, background: "var(--bad-soft)", border: `1px solid ${alpha("var(--bad)", 40)}`, borderRadius: 10, padding: "10px 14px", fontSize: 12, color: "var(--bad)", lineHeight: 1.7 }}
            >
              <b>{/נשמרה אבל/.test(saveError) ? "העסקה נשמרה חלקית." : "העסקה לא נשמרה."}</b> שום דבר ממה שמילאת לא אבד — הטופס נשאר פתוח. תוכל לנסות לשמור שוב.
              <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 6, direction: "ltr", textAlign: "left" }}>{saveError}</div>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--surface-3)" }}>
            {step > 1 ? (
              <button className="pill" onClick={() => setStep((s) => s - 1)}>
                ← Back
              </button>
            ) : (
              <span />
            )}
            {step < 4 ? (
              <button style={BP} onClick={() => setStep((s) => s + 1)}>
                Continue →
              </button>
            ) : (
              <button style={BS} onClick={onSave}>
                ✓ Save Trade
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// What this trade would break in the rules the trader set for this account.
// Shown, never enforced: the journal records decisions, it does not make them.
function RuleWarning({ account, form, pnl, editId, journalTrades, CT }) {
  const breaches = useMemo(() => {
    if (!account) return [];
    const candidate = {
      id: editId ?? "__new__",
      date: form.date,
      time: form.time,
      instrument: form.instrument,
      contractTypeId: form.contractTypeId,
      totalContracts: form.totalContracts,
      pnl: Number(pnl) || 0,
      exits: [],
    };
    const out = tradeViolations(account, candidate, CT).map((v) => `${v.label}: ${v.detail}`);

    // The count rules need the rest of the day, and an edit must not count itself twice.
    const sameDay = (journalTrades || []).filter((t) => t.accountId === account.id && t.date === form.date && t.id !== editId);
    const n = sameDay.length + 1;
    if (account.max_trades_day != null && n > Number(account.max_trades_day)) {
      out.push(`עסקאות ביום: זו תהיה עסקה מספר ${n} מתוך ${account.max_trades_day} מותרות`);
    }
    return out;
  }, [account, form.date, form.time, form.instrument, form.contractTypeId, form.totalContracts, pnl, editId, journalTrades, CT]);

  if (!breaches.length) return null;

  return (
    <div
      dir="rtl"
      style={{
        marginTop: 16,
        padding: "10px 12px",
        borderRadius: 10,
        background: "var(--bad-soft)",
        border: "1px solid var(--bad)",
        fontSize: 11,
        lineHeight: 1.7,
        color: "var(--bad)",
      }}
    >
      <b>🛡️ העסקה הזו חורגת מהחוקים שלך:</b>
      {breaches.map((b) => (
        <div key={b} style={{ color: "var(--ink-2)" }}>• {b}</div>
      ))}
      <div style={{ color: "var(--ink-muted)", marginTop: 4 }}>אפשר לשמור בכל מקרה — החריגה תירשם ביומן ותופיע בדוח המשמעת.</div>
    </div>
  );
}
