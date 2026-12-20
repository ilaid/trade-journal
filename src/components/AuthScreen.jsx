import { useState } from "react";
import { sb } from "../lib/supabase";
import { alpha } from "../lib/color";

export default function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const submit = async () => {
    if (!email || !password) {
      setError("Please fill in all fields");
      return;
    }
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      if (mode === "register") {
        const { error: e } = await sb.auth.signUp({ email, password });
        if (e) throw e;
        setSuccess("Account created! Check your email to confirm, then log in.");
        setMode("login");
      } else {
        const { data, error: e } = await sb.auth.signInWithPassword({ email, password });
        if (e) throw e;
        onAuth(data.user);
      }
    } catch (e) {
      setError(e.message || "Something went wrong");
    }
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--page)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Inter',system-ui,sans-serif", padding: 20 }}>
      <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 20, padding: "44px 48px", width: "100%", maxWidth: 420, boxShadow: "0 20px 50px rgba(15,23,42,.10)" }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ width: 48, height: 48, borderRadius: "50%", background: "var(--accent-soft)", border: "1px solid var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px", boxShadow: "0 0 20px rgba(91,82,224,.2)" }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--accent)", boxShadow: "0 0 8px var(--accent)" }} />
          </div>
          <div style={{ fontFamily: "'Syne',sans-serif", fontSize: 20, fontWeight: 800, color: "var(--ink)", letterSpacing: ".01em" }}>TradeMethod</div>
          <div style={{ fontSize: 10, color: "var(--faint)", marginTop: 4, letterSpacing: ".1em", textTransform: "uppercase" }}>Trading Journal</div>
        </div>
        <div style={{ display: "flex", background: "var(--surface-3)", borderRadius: 10, padding: 4, marginBottom: 24 }}>
          {["login", "register"].map((m) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setError("");
                setSuccess("");
              }}
              style={{ flex: 1, padding: "8px 0", borderRadius: 7, border: "none", background: mode === m ? "var(--accent-soft)" : "transparent", color: mode === m ? "var(--accent)" : "var(--ink-muted)", cursor: "pointer", fontSize: 12, fontFamily: "'Inter',system-ui,sans-serif", fontWeight: 500 }}
            >
              {m === "login" ? "Sign In" : "Create Account"}
            </button>
          ))}
        </div>
        {["Email", "Password"].map((label, i) => (
          <div key={label} style={{ marginBottom: i === 0 ? 14 : 20 }}>
            <div style={{ fontSize: 10, color: "var(--ink-muted)", marginBottom: 5, textTransform: "uppercase", letterSpacing: ".08em" }}>{label}</div>
            <input
              type={i === 1 ? "password" : "email"}
              value={i === 0 ? email : password}
              onChange={(e) => (i === 0 ? setEmail(e.target.value) : setPassword(e.target.value))}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder={i === 0 ? "your@email.com" : "••••••••"}
              className="inp"
            />
          </div>
        ))}
        {error && <div style={{ background: "var(--bad-soft)", border: `1px solid ${alpha("var(--bad)", 33)}`, borderRadius: 8, padding: "8px 12px", fontSize: 11, color: "var(--bad)", marginBottom: 14 }}>{error}</div>}
        {success && <div style={{ background: "var(--good-soft)", border: `1px solid ${alpha("var(--good)", 33)}`, borderRadius: 8, padding: "8px 12px", fontSize: 11, color: "var(--good)", marginBottom: 14 }}>{success}</div>}
        <button
          onClick={submit}
          disabled={loading}
          style={{ width: "100%", background: "var(--accent)", border: "1px solid var(--accent)", borderRadius: 10, color: "var(--on-accent)", padding: "12px 0", cursor: loading ? "not-allowed" : "pointer", fontSize: 13, fontFamily: "'Inter',system-ui,sans-serif", fontWeight: 600, opacity: loading ? 0.7 : 1 }}
        >
          {loading ? "Loading..." : mode === "login" ? "Sign In →" : "Create Account →"}
        </button>
        {mode === "login" && (
          <div style={{ textAlign: "center", marginTop: 16, fontSize: 11, color: "var(--faint)" }}>
            No account?{" "}
            <span onClick={() => setMode("register")} style={{ color: "var(--accent)", cursor: "pointer" }}>
              Create one free
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
