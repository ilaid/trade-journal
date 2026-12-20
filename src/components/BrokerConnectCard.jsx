import { useEffect, useState } from "react";
import { BP } from "../lib/constants";
import { connectTradovate, disconnectTradovate, syncTradovate, listConnections, startTradovateOAuth } from "../lib/broker";

const blankForm = () => ({ env: "demo", name: "", password: "", label: "", accountId: "", appId: "", cid: "", sec: "" });

// A prop trader gets a new Tradovate login for every account the firm issues,
// so this card manages a LIST of connections — each one feeding one תיק.
export default function BrokerConnectCard({ userId, accounts = [] }) {
  const [conns, setConns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(blankForm());
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null); // {kind:'ok'|'err', text}
  const [advanced, setAdvanced] = useState(false);
  const [usePassword, setUsePassword] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setConns(await listConnections(userId));
    setLoading(false);
  };
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // The OAuth callback sends the browser back here with the outcome in the URL.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const outcome = q.get("tradovate");
    if (!outcome) return;
    if (outcome === "connected") setMsg({ kind: "ok", text: "התיק חובר בהצלחה. העסקאות ייובאו אוטומטית." });
    else setMsg({ kind: "err", text: `החיבור נכשל: ${q.get("reason") || "שגיאה לא ידועה"}` });
    // Clear it so a refresh doesn't show the same banner again.
    q.delete("tradovate");
    q.delete("reason");
    const rest = q.toString();
    window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const accountName = (id) => accounts.find((a) => String(a.id) === String(id))?.name || "";

  const oauth = async () => {
    setBusy("oauth");
    setMsg(null);
    try {
      const { url } = await startTradovateOAuth({ env: form.env, accountId: form.accountId || null, label: form.label });
      window.location.href = url;
    } catch (e) {
      setMsg({ kind: "err", text: String(e.message || e) });
      setBusy("");
    }
  };

  const connect = async () => {
    setBusy("connect");
    setMsg(null);
    try {
      const r = await connectTradovate(form);
      const n = r.accounts?.length || 0;
      setMsg({ kind: "ok", text: `החיבור הצליח${n ? ` · נמצאו ${n} חשבונות` : ""}. העסקאות ייובאו אוטומטית.` });
      setForm(blankForm());
      setAdding(false);
      await refresh();
    } catch (e) {
      setMsg({ kind: "err", text: String(e.message || e) });
    }
    setBusy("");
  };

  const sync = async (connectionId) => {
    setBusy(`sync-${connectionId || "all"}`);
    setMsg(null);
    try {
      const r = await syncTradovate(connectionId);
      const imported = (r.results || []).reduce((s, x) => s + (x.imported || 0), 0);
      const err = (r.results || []).find((x) => x.error);
      if (err) setMsg({ kind: "err", text: `${err.label ? `${err.label}: ` : ""}${err.error}` });
      else setMsg({ kind: "ok", text: imported ? `יובאו ${imported} עסקאות חדשות.` : "הכול מעודכן — אין עסקאות סגורות חדשות." });
      await refresh();
    } catch (e) {
      setMsg({ kind: "err", text: String(e.message || e) });
    }
    setBusy("");
  };

  const disconnect = async (c) => {
    if (!window.confirm(`לנתק את ${c.label || "החיבור"}? הייבוא האוטומטי שלו ייפסק.`)) return;
    setBusy(`off-${c.id}`);
    try {
      await disconnectTradovate(c.id);
      setMsg(null);
      await refresh();
    } catch (e) {
      setMsg({ kind: "err", text: String(e.message || e) });
    }
    setBusy("");
  };

  const lbl = { fontSize: 11, color: "var(--ink-3)", marginBottom: 4, display: "block" };

  return (
    <div className="sc" dir="rtl" style={{ maxWidth: 460, marginBottom: 10 }}>
      <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 4, textTransform: "uppercase" }}>🔗 ברוקר · Tradovate</div>
      <div style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 14, lineHeight: 1.5 }}>
        לכל תיק פרופ יש התחברות משלו ב-Tradovate — חבר כל אחד בנפרד ובחר לאיזה תיק ביומן הוא מזין. העסקאות הסגורות ייובאו אוטומטית עם כניסה, יציאה, חוזים ורווח אמיתיים.
      </div>

      {loading ? (
        <div style={{ fontSize: 11, color: "var(--faint)" }}>טוען…</div>
      ) : (
        <>
          {conns.map((c) => {
            const ok = c.status === "connected";
            return (
              <div key={c.id} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", marginBottom: 8, background: "var(--surface-2)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: ok ? "var(--good)" : "var(--bad)", flexShrink: 0 }} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>{c.label || "(ללא שם)"}</span>
                  <span style={{ fontSize: 9, color: "var(--ink-muted)", border: "1px solid var(--border-2)", borderRadius: 5, padding: "1px 5px" }}>{c.env === "live" ? "Live" : "Demo"}</span>
                  {c.auth_type === "oauth" && <span style={{ fontSize: 9, color: "var(--accent)", border: "1px solid var(--accent)", background: "var(--accent-soft)", borderRadius: 5, padding: "1px 5px" }}>🔐 OAuth</span>}
                </div>
                <div style={{ fontSize: 10, color: "var(--ink-muted)", marginBottom: 8, lineHeight: 1.6 }}>
                  {c.account_id ? `מזין לתיק: ${accountName(c.account_id) || `#${c.account_id}`}` : "לא משויך לתיק — ייכנס לתיק הפעיל"}
                  <br />
                  {c.last_sync_at ? `סנכרון אחרון: ${new Date(c.last_sync_at).toLocaleString("he-IL")}` : "טרם סונכרן."}
                  {c.last_error && <span style={{ color: "var(--bad)" }}><br />{c.last_error}</span>}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => sync(c.id)} disabled={!!busy} style={{ ...BP, padding: "5px 12px", fontSize: 10 }}>
                    {busy === `sync-${c.id}` ? "מסנכרן…" : "סנכרן"}
                  </button>
                  <button onClick={() => disconnect(c)} disabled={!!busy} style={{ background: "var(--bad-soft)", border: "1px solid var(--bad)", borderRadius: 8, color: "var(--bad)", cursor: "pointer", fontSize: 10, padding: "5px 10px" }}>
                    נתק
                  </button>
                </div>
              </div>
            );
          })}

          {conns.length > 1 && (
            <button onClick={() => sync()} disabled={!!busy} style={{ ...BP, padding: "6px 14px", fontSize: 10, marginBottom: 10 }}>
              {busy === "sync-all" ? "מסנכרן הכול…" : "סנכרן את כל התיקים"}
            </button>
          )}

          {!adding ? (
            <button onClick={() => { setAdding(true); setMsg(null); }} style={{ background: "none", border: "1px dashed var(--faint)", borderRadius: 8, color: "var(--ink-3)", cursor: "pointer", fontSize: 11, padding: "7px 14px", width: "100%" }}>
              + הוסף תיק מסחר
            </button>
          ) : (
            <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
              <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
                {["demo", "live"].map((e) => (
                  <button key={e} onClick={() => set("env", e)} className="pill" style={form.env === e ? { background: "var(--accent)", color: "var(--on-accent)", borderColor: "var(--accent)" } : {}}>
                    {e === "demo" ? "Demo" : "Live"}
                  </button>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                <div>
                  <span style={lbl}>כינוי לחיבור</span>
                  <input className="inp" value={form.label} onChange={(e) => set("label", e.target.value)} placeholder="למשל: Lucid 50K" />
                </div>
                <div>
                  <span style={lbl}>מזין לתיק ביומן</span>
                  <select className="inp" value={form.accountId} onChange={(e) => set("accountId", e.target.value)}>
                    <option value="">— התיק הפעיל —</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <button onClick={oauth} disabled={!!busy} style={{ ...BP, width: "100%", padding: "10px 16px", fontSize: 12 }}>
                {busy === "oauth" ? "מעביר ל-Tradovate…" : "🔐 התחבר דרך Tradovate"}
              </button>
              <div style={{ fontSize: 10, color: "var(--faint)", marginTop: 6, lineHeight: 1.5 }}>
                תועבר לעמוד ההתחברות של Tradovate עצמה. הסיסמה שלך לא עוברת דרך היומן ולא נשמרת אצלנו.
              </div>

              <button onClick={() => setUsePassword((p) => !p)} style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", fontSize: 10, padding: "6px 0", marginTop: 4 }}>
                {usePassword ? "− בטל" : "התחברות עם שם משתמש וסיסמה במקום"}
              </button>

              {usePassword && (
                <div style={{ borderTop: "1px dashed var(--border)", paddingTop: 10, marginTop: 4 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <div>
                      <span style={lbl}>שם משתמש</span>
                      <input className="inp" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Tradovate login" />
                    </div>
                    <div>
                      <span style={lbl}>סיסמה</span>
                      <input className="inp" type="password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="••••••••" />
                    </div>
                  </div>

                  <button onClick={() => setAdvanced((a) => !a)} style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", fontSize: 10, padding: "2px 0", marginBottom: 8 }}>
                    {advanced ? "− השתמש באפליקציה של המערכת" : "+ השתמש במפתחות API משלי (מתקדם)"}
                  </button>

                  {advanced && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                      <div>
                        <span style={lbl}>App ID</span>
                        <input className="inp" value={form.appId} onChange={(e) => set("appId", e.target.value)} placeholder="e.g. TradeMethod" />
                      </div>
                      <div>
                        <span style={lbl}>CID</span>
                        <input className="inp" value={form.cid} onChange={(e) => set("cid", e.target.value)} placeholder="numeric" />
                      </div>
                      <div style={{ gridColumn: "1 / -1" }}>
                        <span style={lbl}>API Secret (sec)</span>
                        <input className="inp" value={form.sec} onChange={(e) => set("sec", e.target.value)} placeholder="from Tradovate API Access" />
                      </div>
                    </div>
                  )}

                  <button onClick={connect} disabled={!!busy} style={{ ...BP, padding: "7px 16px", fontSize: 11 }}>
                    {busy === "connect" ? "מתחבר…" : "חבר ובדוק"}
                  </button>
                </div>
              )}

              <div style={{ marginTop: 12 }}>
                <button onClick={() => { setAdding(false); setForm(blankForm()); setUsePassword(false); setMsg(null); }} style={{ background: "none", border: "1px solid var(--border-2)", borderRadius: 8, color: "var(--ink-3)", cursor: "pointer", fontSize: 11, padding: "7px 14px" }}>
                  ביטול
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {msg && <div style={{ marginTop: 10, fontSize: 11, color: msg.kind === "ok" ? "var(--good)" : "var(--bad)", lineHeight: 1.5 }}>{msg.text}</div>}
    </div>
  );
}
