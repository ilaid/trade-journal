// Begin an OAuth authorisation for one trading account.
//
// POST /api/tradovate/oauth/start   (Authorization: Bearer <supabase access token>)
//   body: { env?, accountId?, label? }  →  { url }
// The client sends the browser to `url`. Tradovate hosts the login, so this app
// never sees the trader's password. The callback arrives with no session of
// ours, which is why we stash who started the flow against a one-time `state`.
import { supaAdmin } from "../../_lib/trade.js";
import { userFromRequest } from "../../_lib/auth.js";
import { authorizeUrl } from "../../_lib/tradovate.js";

export const redirectUri = (req) =>
  process.env.TRADOVATE_REDIRECT_URI || `https://${req.headers["x-forwarded-host"] || req.headers.host}/api/tradovate/oauth/callback`;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });

  const supa = supaAdmin();
  if (!supa) return res.status(500).json({ error: "Server not configured: add SUPABASE_SERVICE_ROLE_KEY in Vercel env vars." });

  const userId = await userFromRequest(req);
  if (!userId) return res.status(401).json({ error: "Not authenticated" });

  const clientId = process.env.TRADOVATE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.TRADOVATE_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return res.status(503).json({
      error: "Tradovate OAuth is not configured yet. Add TRADOVATE_OAUTH_CLIENT_ID and TRADOVATE_OAUTH_CLIENT_SECRET in the server env.",
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  body = body || {};

  const env = body.env === "live" ? "live" : "demo";
  const state = `${globalThis.crypto.randomUUID()}${globalThis.crypto.randomUUID()}`.replace(/-/g, "");

  // Authorisations that were never completed are just noise after 15 minutes.
  await supa.from("oauth_states").delete().lt("created_at", new Date(Date.now() - 15 * 60_000).toISOString());

  const { error } = await supa.from("oauth_states").insert({
    state,
    user_id: userId,
    account_id: body.accountId ? Number(body.accountId) : null,
    label: (body.label || "").trim() || null,
    env,
  });
  if (error) return res.status(500).json({ error: error.message });

  return res.status(200).json({ url: authorizeUrl({ clientId, redirectUri: redirectUri(req), state, env }) });
}
