import { useMemo, useState } from "react";
import { BP, BS } from "../../lib/constants";
import { f$ } from "../../lib/calc";
import { accountStats } from "../../lib/accounts";
import { DAY_NAMES, SIZE_NAMES, isLocked } from "../../lib/rules";

const BLANK_ACC = {
  name: "", firm: "", size: "", profit_target: "", max_drawdown: "",
  drawdown_type: "trailing", daily_loss_limit: "", daily_loss_pct: "",
  consistency_pct: "", status: "active", start_date: "", notes: "",
  // self-imposed rules
  risk_per_trade: "", max_contracts: "", weekly_loss_limit: "",
  max_trades_day: "", max_trades_week: "", session_start: "", session_end: "",
  trading_days: [], allowed_sizes: [], allowed_instruments: [], rules_locked_until: "",
};

const STATUSES = [
  ["active", "פעיל"],
  ["passed", "עבר"],
  ["failed", "נכשל"],
  ["archived", "בארכיון"],
];

export default function Accounts({ accounts, trades, todayKey, activeId, onSetActive, onCreate, onUpdate, onDelete, onAdopt, INST = [] }) {
  const [editing, setEditing] = useState(null); // null | "new" | row
  const [f, setF] = useState(BLANK_ACC);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const unassigned = useMemo(() => (trades || []).filter((t) => !t.accountId).length, [trades]);

  const openNew = () => {
    setF(BLANK_ACC);
    setEditing("new");
  };
  const openEdit = (a) => {
    setF({
      ...BLANK_ACC,
      ...a,
      size: a.size ?? "", profit_target: a.profit_target ?? "", max_drawdown: a.max_drawdown ?? "",
      daily_loss_limit: a.daily_loss_limit ?? "", daily_loss_pct: a.daily_loss_pct ?? "",
      consistency_pct: a.consistency_pct ?? "", firm: a.firm ?? "", notes: a.notes ?? "", start_date: a.start_date ?? "",
      risk_per_trade: a.risk_per_trade ?? "", max_contracts: a.max_contracts ?? "", weekly_loss_limit: a.weekly_loss_limit ?? "",
      max_trades_day: a.max_trades_day ?? "", max_trades_week: a.max_trades_week ?? "",
      // Postgres hands back "09:30:00"; <input type="time"> wants "09:30".
      session_start: (a.session_start || "").slice(0, 5), session_end: (a.session_end || "").slice(0, 5),
      trading_days: a.trading_days || [], allowed_sizes: a.allowed_sizes || [],
      allowed_instruments: a.allowed_instruments || [], rules_locked_until: a.rules_locked_until ?? "",
    });
    setEditing(a);
  };

  const save = async () => {
    if (!f.name.trim() || f.size === "") {
      alert("שם התיק וגודל התיק הם שדות חובה");
      return;
    }
    setBusy(true);
    const payload = { ...f, name: f.name.trim() };
    delete payload.id;
    delete payload.user_id;
    delete payload.created_at;
    try {
      if (editing === "new") await onCreate(payload);
      else await onUpdate(editing.id, payload);
      setEditing(null);
    } catch (e) {
      alert("שמירה נכשלה: " + (e.message || e));
    }
    setBusy(false);
  };

  if (editing)
    return (
      <AccountForm
        f={f} set={set} save={save} busy={busy} onCancel={() => setEditing(null)}
        isNew={editing === "new"} INST={INST} todayKey={todayKey}
        lockedUntil={editing !== "new" ? editing.rules_locked_until : null}
      />
    );

  return (
    <div dir="rtl">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <span style={{ fontSize: 9, color: "var(--ink-muted)", textTransform: "uppercase", letterSpacing: ".06em" }}>תיקי מסחר ותוכנית עבודה</span>
        <button style={{ ...BP, padding: "8px 16px", fontSize: 12 }} onClick={openNew}>
          + תיק חדש
        </button>
      </div>

      {unassigned > 0 && (accounts || []).length > 0 && (
        <div className="sc" style={{ marginBottom: 12, background: "var(--warn-soft)", borderColor: "var(--warn)", fontSize: 12, color: "var(--warn-ink)", lineHeight: 1.6 }}>
          יש לך {unassigned} עסקאות שעדיין לא משויכות לאף תיק (מלפני שהוספנו את התכונה). בחר תיק למטה ולחץ "שייך עסקאות ללא תיק".
        </div>
      )}

      {(accounts || []).length === 0 ? (
        <div style={{ textAlign: "center", padding: "50px 0", color: "var(--faint)" }}>
          <div style={{ fontSize: 34 }}>💼</div>
          <div style={{ fontSize: 12, marginTop: 8 }}>אין תיקים עדיין. הגדר תיק כדי לעקוב אחרי הכללים שלך.</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {accounts.map((a) => (
            <AccountRow
              key={a.id}
              a={a}
              stats={accountStats(a, (trades || []).filter((t) => t.accountId === a.id), todayKey)}
              isActive={a.id === activeId}
              onSetActive={() => onSetActive(a.id)}
              onEdit={() => openEdit(a)}
              onDelete={() => onDelete(a)}
              unassigned={unassigned}
              onAdopt={() => onAdopt(a)}
              todayKey={todayKey}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AccountRow({ a, stats, isActive, onSetActive, onEdit, onDelete, unassigned, onAdopt, todayKey }) {
  const locked = isLocked(a, todayKey);
  const line = (l, v, c) => (
    <div style={{ minWidth: 96 }}>
      <div style={{ fontSize: 9, color: "var(--ink-muted)" }}>{l}</div>
      <div style={{ fontSize: 13, fontWeight: 700, color: c || "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{v}</div>
    </div>
  );
  return (
    <div className="sc" style={{ padding: "14px 16px", borderColor: isActive ? "var(--accent)" : undefined }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 800, color: "var(--ink)" }}>{a.name}</span>
          {a.firm && <span style={{ fontSize: 10, color: "var(--faint)" }}>{a.firm}</span>}
          <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 5, background: "var(--surface-3)", color: "var(--ink-muted)" }}>
            {a.drawdown_type === "static" ? "דראודאון קבוע" : "דראודאון עוקב"}
          </span>
          {isActive && <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 5, background: "var(--accent-soft)", color: "var(--accent)" }}>פעיל</span>}
          {/* Which account's rules are locked is worth seeing from the list,
              not only after opening the form. */}
          {locked && (
            <span
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 5, background: "var(--accent-soft)", color: "var(--accent)", fontWeight: 700 }}
              title="אי אפשר להקל חוק עד לתאריך הזה"
            >
              🔒 נעול עד {a.rules_locked_until}
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {!isActive && (
            <button className="pill" onClick={onSetActive} style={{ fontSize: 10 }}>
              הפוך לפעיל
            </button>
          )}
          {unassigned > 0 && (
            <button className="pill" onClick={onAdopt} style={{ fontSize: 10, borderColor: "var(--warn)", color: "var(--warn-ink)" }}>
              שייך {unassigned} עסקאות ללא תיק
            </button>
          )}
          <button className="pill" onClick={onEdit} style={{ fontSize: 10 }}>
            ערוך
          </button>
          <button onClick={onDelete} style={{ background: "none", border: "none", color: "var(--border-2)", cursor: "pointer", fontSize: 15 }}>
            ✕
          </button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        {line("גודל", f$(stats.size))}
        {line("יתרה", f$(stats.balance), stats.totalPnl >= 0 ? "var(--good)" : "var(--bad)")}
        {stats.ddBuffer != null && line("מרווח דראודאון", f$(Math.max(0, stats.ddBuffer)), stats.ddBreached ? "var(--bad)" : "var(--ink)")}
        {stats.dailyLimit != null && line("מגבלה יומית", f$(stats.dailyLimit))}
        {stats.target != null && line("יעד", `${Math.round(stats.targetPct)}%`, stats.targetHit ? "var(--good)" : "var(--accent)")}
        {line("עסקאות", stats.trades)}
      </div>
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <div>
      <span className="fl" style={{ display: "block", textAlign: "right" }}>{label}</span>
      {children}
      {hint && <div style={{ fontSize: 9, color: "var(--faint)", marginTop: 3 }}>{hint}</div>}
    </div>
  );
}

function AccountForm({ f, set, save, busy, onCancel, isNew, INST, todayKey, lockedUntil }) {
  const locked = isLocked({ rules_locked_until: lockedUntil }, todayKey);
  return (
    <div dir="rtl">
      <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 14 }}>{isNew ? "תיק חדש" : "עריכת תיק"}</div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
        <Field label="שם התיק"><input className="inp" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Lucid 25K" /></Field>
        <Field label="חברה / ברוקר"><input className="inp" value={f.firm} onChange={(e) => set("firm", e.target.value)} placeholder="Lucid" /></Field>
        <Field label="גודל התיק"><input className="inp" type="number" step="any" value={f.size} onChange={(e) => set("size", e.target.value)} placeholder="25000" /></Field>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
        <Field label="יעד רווח" hint="לעבור / למשיכה"><input className="inp" type="number" step="any" value={f.profit_target} onChange={(e) => set("profit_target", e.target.value)} placeholder="1500" /></Field>
        <Field label="דראודאון מקסימלי"><input className="inp" type="number" step="any" value={f.max_drawdown} onChange={(e) => set("max_drawdown", e.target.value)} placeholder="1000" /></Field>
        <Field label="סוג דראודאון" hint="עוקב = זז אחרי שיא הרווח">
          <select className="inp" value={f.drawdown_type} onChange={(e) => set("drawdown_type", e.target.value)}>
            <option value="trailing">עוקב (Trailing)</option>
            <option value="static">קבוע (Static)</option>
          </select>
        </Field>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
        <Field label="מגבלת הפסד יומית ($)" hint="אם ריק — יחושב מהאחוז"><input className="inp" type="number" step="any" value={f.daily_loss_limit} onChange={(e) => set("daily_loss_limit", e.target.value)} placeholder="100" /></Field>
        <Field label="או % מהדראודאון" hint="למשל 10 = 10% מהדראודאון"><input className="inp" type="number" step="any" value={f.daily_loss_pct} onChange={(e) => set("daily_loss_pct", e.target.value)} placeholder="10" /></Field>
        <Field label="כלל עקביות (%)" hint="מקס' אחוז מהרווח ביום אחד"><input className="inp" type="number" step="any" value={f.consistency_pct} onChange={(e) => set("consistency_pct", e.target.value)} placeholder="30" /></Field>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
        <Field label="תאריך התחלה"><input className="inp" type="date" value={f.start_date} onChange={(e) => set("start_date", e.target.value)} /></Field>
        <Field label="סטטוס">
          <select className="inp" value={f.status} onChange={(e) => set("status", e.target.value)}>
            {STATUSES.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="הערות"><input className="inp" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
      </div>

      <RulesSection f={f} set={set} INST={INST} locked={locked} lockedUntil={lockedUntil} isNew={isNew} />

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14 }}>
        <button className="pill" onClick={onCancel}>ביטול</button>
        <button style={BS} onClick={save} disabled={busy}>{busy ? "שומר…" : "✓ שמור תיק"}</button>
      </div>
    </div>
  );
}

// Toggle a value in and out of an allowlist. An empty list means "no
// restriction" everywhere in this feature, so clearing the last chip removes
// the rule rather than forbidding everything.
const toggleIn = (arr, v) => ((arr || []).includes(v) ? (arr || []).filter((x) => x !== v) : [...(arr || []), v]);

function Chips({ options, value, onChange }) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map(([v, label]) => {
        const on = (value || []).includes(v);
        return (
          <button key={String(v)} type="button" className={"pill" + (on ? " on" : "")} onClick={() => onChange(toggleIn(value, v))} style={{ fontSize: 11 }}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

const plusDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

function RulesSection({ f, set, INST, locked, lockedUntil, isNew }) {
  const g3 = { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 };

  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>🛡️ החוקים שאני מציב לעצמי</div>
      <div style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 14, lineHeight: 1.6 }}>
        אלה לא המספרים של חברת הפרופ — אלה שלך. שדה ריק פירושו "בלי הגבלה". המערכת תבדוק כל עסקה מול החוקים ותתריע, אבל היא לא סוגרת פוזיציות בשבילך.
      </div>

      {locked && (
        <div className="sc" style={{ marginBottom: 12, background: "var(--accent-soft)", borderColor: "var(--accent)", fontSize: 11, color: "var(--ink-2)", lineHeight: 1.7 }}>
          🔒 <b>החוקים נעולים עד {lockedUntil}.</b> אפשר להחמיר חוק בכל רגע, אבל לא להקל אותו ולא לקצר את הנעילה — גם לא מכאן. הנעילה נאכפת במסד הנתונים עצמו, כך שהיא תקפה גם אם תנסה לעקוף אותה.
        </div>
      )}

      <div style={g3}>
        <Field label="סיכון מקסימלי לעסקה ($)" hint="הפסד גדול מזה נספר כחריגה">
          <input className="inp" type="number" step="any" value={f.risk_per_trade} onChange={(e) => set("risk_per_trade", e.target.value)} placeholder="200" />
        </Field>
        <Field label="מגבלת הפסד שבועית ($)">
          <input className="inp" type="number" step="any" value={f.weekly_loss_limit} onChange={(e) => set("weekly_loss_limit", e.target.value)} placeholder="300" />
        </Field>
        <Field label="כמות חוזים מקסימלית">
          <input className="inp" type="number" step="1" value={f.max_contracts} onChange={(e) => set("max_contracts", e.target.value)} placeholder="2" />
        </Field>
      </div>

      <div style={g3}>
        <Field label="עסקאות מקסימום ליום" hint="הבלם מול מסחר יתר">
          <input className="inp" type="number" step="1" value={f.max_trades_day} onChange={(e) => set("max_trades_day", e.target.value)} placeholder="3" />
        </Field>
        <Field label="עסקאות מקסימום לשבוע">
          <input className="inp" type="number" step="1" value={f.max_trades_week} onChange={(e) => set("max_trades_week", e.target.value)} placeholder="12" />
        </Field>
        <Field label="שעות מסחר מותרות" hint="לפי השעה שרשומה בעסקה">
          <div style={{ display: "flex", gap: 6 }}>
            <input className="inp" type="time" value={f.session_start} onChange={(e) => set("session_start", e.target.value)} />
            <input className="inp" type="time" value={f.session_end} onChange={(e) => set("session_end", e.target.value)} />
          </div>
        </Field>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
        <Field label="ימי מסחר מותרים" hint="בלי בחירה — כל הימים מותרים">
          <Chips options={DAY_NAMES.map((n, i) => [i, n])} value={f.trading_days} onChange={(v) => set("trading_days", v)} />
        </Field>
        <Field label="גודל חוזה מותר" hint="בלי בחירה — הכל מותר">
          <Chips options={Object.entries(SIZE_NAMES)} value={f.allowed_sizes} onChange={(v) => set("allowed_sizes", v)} />
        </Field>
      </div>

      {INST?.length > 0 && (
        <Field label="מכשירים מותרים" hint="בלי בחירה — כל המכשירים מותרים">
          <Chips options={INST.map((s) => [s, s])} value={f.allowed_instruments} onChange={(v) => set("allowed_instruments", v)} />
        </Field>
      )}

      <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 12, border: "1px dashed var(--accent)", background: "var(--surface-2)" }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>🔒 נעילת החוקים</div>
        <div style={{ fontSize: 11, color: "var(--ink-muted)", marginBottom: 10, lineHeight: 1.6 }}>
          הסוחר שמשנה כלל בשעה 14:00 אחרי שני הפסדים הוא לא אותו אדם שכתב אותו בבוקר. בחר תאריך ועד אליו אי אפשר יהיה להקל אף חוק — רק להחמיר.
          {isNew && " (אפשר גם להגדיר את התיק עכשיו ולנעול בהמשך.)"}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <input className="inp" type="date" style={{ width: "auto" }} value={f.rules_locked_until} onChange={(e) => set("rules_locked_until", e.target.value)} />
          {[7, 14, 30].map((n) => (
            <button key={n} type="button" className="pill" onClick={() => set("rules_locked_until", plusDays(n))} style={{ fontSize: 11 }}>
              {n} יום
            </button>
          ))}
          {!locked && f.rules_locked_until && (
            <button type="button" className="pill" onClick={() => set("rules_locked_until", "")} style={{ fontSize: 11 }}>
              ✕ בטל נעילה
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
