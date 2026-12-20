import { useMemo, useState } from "react";
import { BP, BS } from "../lib/constants";
import { parseCsvFile, applyMapping, detectDuplicates, IMPORT_FIELDS, FILL_FIELDS, FILL_REQUIRED, detectMapping, looksLikeFills, aggregateFills } from "../lib/csvImport";
import { resolveSymbol } from "../lib/instruments";

export default function ImportModal({ CT, existingTrades, onImport, onClose }) {
  const [step, setStep] = useState(1);
  const [broker, setBroker] = useState("");
  const [headers, setHeaders] = useState([]);
  const [rawRows, setRawRows] = useState([]);
  const [mapping, setMapping] = useState({});
  const [preview, setPreview] = useState([]);
  const [checked, setChecked] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [parseError, setParseError] = useState("");
  // A fills export holds one execution per row, so the rows have to be folded
  // back into round trips before any of them is a trade.
  const [fillsMode, setFillsMode] = useState(false);
  const [autoMapped, setAutoMapped] = useState(false);

  const instList = useMemo(() => Object.keys(CT || {}), [CT]);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError("");
    try {
      const { headers: h, rows } = await parseCsvFile(file);
      if (!h.length || !rows.length) {
        setParseError("Couldn't find any rows in that file.");
        return;
      }
      const guess = detectMapping(h);
      const fills = looksLikeFills(h);
      setHeaders(h);
      setRawRows(rows);
      setMapping(guess);
      setFillsMode(fills);
      setAutoMapped(Object.keys(guess).length > 0);
      setStep(2);
    } catch (err) {
      setParseError(err.message || "Failed to parse CSV");
    }
  };

  const setMap = (field, column) => setMapping((m) => ({ ...m, [field]: { column } }));

  const goToPreview = () => {
    const required = fillsMode ? FILL_REQUIRED : IMPORT_FIELDS.filter((f) => f.required);
    const missing = required.filter((f) => !mapping[f.key]?.column && !(fillsMode && f.key === "price" && mapping.entryPrice?.column));
    if (missing.length) {
      setParseError(`Map all required fields: ${missing.map((f) => f.label).join(", ")}`);
      return;
    }
    setParseError("");
    // Micro symbols (MNQ, MES…) map to the parent instrument + its micro contract.
    const rowsOut = fillsMode ? aggregateFills(rawRows, mapping) : applyMapping(rawRows, mapping);
    if (fillsMode && !rowsOut.length) {
      setParseError("לא נמצאה אף עסקה סגורה בקובץ. ייתכן שהעמודות לא מופו נכון, או שכל הפוזיציות עדיין פתוחות.");
      return;
    }
    const normalized = rowsOut.map((r) => {
      const hit = resolveSymbol(r.instrument, instList);
      return hit ? { ...r, instrument: hit.instrument, _micro: hit.micro } : { ...r, _errors: [...r._errors, "instrument"] };
    });
    const withDupes = detectDuplicates(normalized, existingTrades, broker);
    setPreview(withDupes);
    setChecked(Object.fromEntries(withDupes.map((r) => [r._rowIndex, r._errors.length === 0 && !r.isDuplicate])));
    setStep(3);
  };

  const confirmImport = async () => {
    const rowsToImport = preview.filter((r) => checked[r._rowIndex] && r._errors.length === 0);
    setBusy(true);
    const count = await onImport(rowsToImport, broker.trim() || "csv");
    setBusy(false);
    setResult(count);
  };

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mbox" style={{ maxWidth: 760 }}>
        <div style={{ padding: "20px 24px 0", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontFamily: "'Syne',sans-serif", fontSize: 17, fontWeight: 800, color: "var(--ink)" }}>Import Trades</div>
            <div style={{ fontSize: 10, color: "var(--faint)", marginTop: 2 }}>Step {step} of 3</div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "var(--faint)", cursor: "pointer", fontSize: 22, lineHeight: 1 }}>
            ×
          </button>
        </div>

        <div style={{ padding: "16px 24px 24px" }}>
          {result !== null ? (
            <div style={{ textAlign: "center", padding: "30px 0" }}>
              <div style={{ fontSize: 15, color: result.imported ? "var(--good)" : "var(--bad)", fontWeight: 700, marginBottom: 8 }}>
                {result.imported ? "✓" : "✗"} Imported {result.imported} trade{result.imported === 1 ? "" : "s"}
              </div>
              {/* Rows the database refused are named here rather than left in
                  the console, where the trader will never look for them. */}
              {result.failed > 0 && (
                <div dir="rtl" style={{ fontSize: 12, color: "var(--bad)", lineHeight: 1.7, marginBottom: 10, maxWidth: 420, margin: "0 auto 10px" }}>
                  {result.failed} שורות נדחו ולא נשמרו.
                  {result.reason && <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4, direction: "ltr", textAlign: "left" }}>{result.reason}</div>}
                </div>
              )}
              <button style={BP} onClick={onClose}>
                Done
              </button>
            </div>
          ) : (
            <>
              {step === 1 && (
                <>
                  <div style={{ fontSize: 12, color: "var(--ink-muted)", marginBottom: 14, lineHeight: 1.5 }}>
                    Upload a CSV export where each row is one completed trade (entry + exit + P&amp;L). Works with most brokers' "trade history" / "performance report" exports.
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <span className="fl">Broker name (optional)</span>
                    <input className="inp" value={broker} onChange={(e) => setBroker(e.target.value)} placeholder="e.g. Tradovate, NinjaTrader…" />
                  </div>
                  <input type="file" accept=".csv" onChange={onFile} className="inp" />
                  {parseError && <div style={{ color: "var(--bad)", fontSize: 11, marginTop: 8 }}>{parseError}</div>}
                </>
              )}

              {step === 2 && (
                <>
                  <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 10, textTransform: "uppercase" }}>Map CSV Columns</div>

                  <div dir="rtl" style={{ marginBottom: 12, padding: "10px 12px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                    {autoMapped && (
                      <div style={{ fontSize: 11, color: "var(--good)", marginBottom: 8, lineHeight: 1.6 }}>
                        ✓ זיהיתי את העמודות אוטומטית. עבור עליהן ותקן אם משהו לא מדויק.
                      </div>
                    )}
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12, color: "var(--ink)" }}>
                      <input type="checkbox" checked={fillsMode} onChange={(e) => setFillsMode(e.target.checked)} />
                      הקובץ מכיל פקודות (fills) ולא עסקאות שלמות
                    </label>
                    <div style={{ fontSize: 10, color: "var(--ink-muted)", marginTop: 6, lineHeight: 1.6 }}>
                      {fillsMode
                        ? "\u05d0\u05d0\u05d7\u05d3 \u05d0\u05ea \u05d4\u05e4\u05e7\u05d5\u05d3\u05d5\u05ea \u05dc\u05e2\u05e1\u05e7\u05d0\u05d5\u05ea \u05e9\u05dc\u05de\u05d5\u05ea \u05dc\u05e4\u05d9 FIFO: \u05db\u05e0\u05d9\u05e1\u05d5\u05ea \u05de\u05de\u05d5\u05e6\u05e2\u05d5\u05ea, \u05d5\u05db\u05dc \u05d9\u05e6\u05d9\u05d0\u05d4 \u05d7\u05dc\u05e7\u05d9\u05ea \u05e0\u05e9\u05de\u05e8\u05ea \u05d1\u05e0\u05e4\u05e8\u05d3. \u05e4\u05d5\u05d6\u05d9\u05e6\u05d9\u05d4 \u05e9\u05e0\u05e9\u05d0\u05e8\u05d4 \u05e4\u05ea\u05d5\u05d7\u05d4 \u05d1\u05e1\u05d5\u05e3 \u05d4\u05e7\u05d5\u05d1\u05e5 \u05dc\u05d0 \u05ea\u05d9\u05d5\u05d1\u05d0."
                        : "\u05db\u05dc \u05e9\u05d5\u05e8\u05d4 \u05d4\u05d9\u05d0 \u05e2\u05e1\u05e7\u05d4 \u05e9\u05dc\u05de\u05d4 \u2014 \u05db\u05e0\u05d9\u05e1\u05d4 \u05d5\u05d9\u05e6\u05d9\u05d0\u05d4 \u05d1\u05d0\u05d5\u05ea\u05d4 \u05e9\u05d5\u05e8\u05d4."}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    {(fillsMode ? FILL_FIELDS : IMPORT_FIELDS).map((f) => (
                      <div key={f.key}>
                        <span className="fl">
                          {f.label}
                          {f.required && <span style={{ color: "var(--bad)" }}> *</span>}
                        </span>
                        <select className="inp" value={mapping[f.key]?.column || ""} onChange={(e) => setMap(f.key, e.target.value)}>
                          <option value="">— not mapped —</option>
                          {headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  {parseError && <div style={{ color: "var(--bad)", fontSize: 11, marginTop: 10 }}>{parseError}</div>}
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--surface-3)" }}>
                    <button className="pill" onClick={() => setStep(1)}>
                      ← Back
                    </button>
                    <button style={BP} onClick={goToPreview}>
                      Preview →
                    </button>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div style={{ fontSize: 9, color: "var(--ink-muted)", marginBottom: 10, textTransform: "uppercase" }}>
                    Preview ({preview.filter((r) => checked[r._rowIndex]).length} of {preview.length} selected)
                  </div>
                  <div style={{ maxHeight: 360, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
                    {preview.map((r) => {
                      const hasError = r._errors.length > 0;
                      return (
                        <div key={r._rowIndex} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: "1px solid var(--surface-3)", opacity: hasError ? 0.5 : 1 }}>
                          <input type="checkbox" disabled={hasError} checked={!!checked[r._rowIndex]} onChange={(e) => setChecked((c) => ({ ...c, [r._rowIndex]: e.target.checked }))} />
                          <span style={{ fontSize: 11, color: "var(--ink-3)", minWidth: 90 }}>{r.date || "?"}</span>
                          <span style={{ fontSize: 11, color: "var(--accent)", minWidth: 40 }}>{r.instrument || "?"}</span>
                          <span style={{ fontSize: 11, color: r.direction === "Long" ? "var(--good)" : "var(--bad)", minWidth: 50 }}>{r.direction || "?"}</span>
                          <span style={{ fontSize: 11, color: "var(--ink-3)", minWidth: 60 }}>{r.entryPrice}</span>
                          <span style={{ fontSize: 11, color: "var(--ink-3)", minWidth: 60 }}>{r.exitPrice}</span>
                          <span style={{ fontSize: 11, color: "var(--ink-muted)", flex: 1 }}>
                            {hasError && `⚠ bad ${r._errors.join(", ")}`}
                            {!hasError && r.isDuplicate && "possible duplicate"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--surface-3)" }}>
                    <button className="pill" onClick={() => setStep(2)}>
                      ← Back
                    </button>
                    <button style={BS} onClick={confirmImport} disabled={busy}>
                      {busy ? "Importing…" : `✓ Import ${preview.filter((r) => checked[r._rowIndex]).length} trades`}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
