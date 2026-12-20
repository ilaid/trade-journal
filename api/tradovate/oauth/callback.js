// Finish an OAuth authorisation.
//
// GET /api/tradovate/oauth/callback?code=…&state=…
// Tradovate sends the trader's browser here after they approve. There is no
// session of ours on this request, so `state` is what tells us who it is — it
// is single-use and expires, and an unknown one is rejected outright.
import { supaAdmin } from "../../_lib/trade.js";
import { exchangeCode, me } from "../../_lib/tradovate.js";
import { redirectUri } from "./start.js";

const back = (res, params) => {
  const q = new URLSearchParams(params).toString();
  res.setHeader("Location", `/?${q}`);
  return res.status(302).end();
};

export default async function handler(req, res) {
  const supa = supaAdmin();
  if (!supa) return back(res, { tradovate: "error", reason: "server-not-configured" });

  const { code, state, error: oauthError } = req.query || {};
  if (oauthError) return back(res, { tradovate: "error", reason: String(oauthError).slice(0, 120) });
  if (!code || !state) return back(res, { tradovate: "error", reason: "missing-code" });

  // Single-use: take the row and delete it in the same step.
  const { data: pending } = await supa.from("oauth_states").select("*").eq("state", state).maybeSingle();
  await supa.from("oauth_states").delete().eq("state", state);
  if (!pending) return back(res, { tradovate: "error", reason: "expired-or-unknown-state" });

  const env = pending.env === "live" ? "live" : "demo";

  let tok;
  try {
    tok = await exchangeCode({
      code,
      redirectUri: redirectUri(req),
      clientId: process.env.TRADOVATE_OAUTH_CLIENT_ID,
      clientSecret: process.env.TRADOVATE_OAUTH_CLIENT_SECRET,
      env,
    });
  } catch (e) {
    return back(res, { tradovate: "error", reason: String(e.message || e).slice(0, 160) });
  }

  // Identify the login so the same one cannot be connected twice. Best effort —
  // the connection is perfectly usable without it.
  const who = await me(tok.accessToken, env);
  const login = who?.name || who?.userName || "";

  const row = {
    broker: "tradovate",
    env,
    auth_type: "oauth",
    // No password is ever stored for an OAuth connection.
    creds: login ? { name: login } : {},
    account_id: pending.account_id,
    label: pending.label || login || "Tradovate",
    access_token: tok.accessToken,
    token_expires_at: tok.expiresAt,
    refresh_token: tok.refreshToken,
    refresh_expires_at: tok.refreshExpiresAt,
    status: "connected",
    last_error: null,
    updated_at: new Date().toISOString(),
  };

  let existing = null;
  if (login) {
    const { data } = await supa
      .from("broker_connections")
      .select("id")
      .eq("user_id", pending.user_id)
      .eq("broker", "tradovate")
      .eq("env", env)
      .eq("creds->>name", login)
      .maybeSingle();
    existing = data;
  }

  const { error: writeErr } = existing?.id
    ? await supa.from("broker_connections").update(row).eq("id", existing.id)
    : await supa.from("broker_connections").insert({ user_id: pending.user_id, ...row });
  if (writeErr) return back(res, { tradovate: "error", reason: String(writeErr.message).slice(0, 160) });

  return back(res, { tradovate: "connected" });
}
