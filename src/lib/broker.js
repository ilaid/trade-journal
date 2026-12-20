import { sb } from "./supabase";

// Calls to the server-side Tradovate endpoints, authenticated with the user's
// current Supabase session token so the server can resolve who they are.
async function authedPost(path, body) {
  const { data } = await sb.auth.getSession();
  const token = data?.session?.access_token;
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {}),
  });
  let json;
  try {
    json = await res.json();
  } catch {
    json = {};
  }
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

// Returns the NinjaTrader-hosted URL to send the trader to. They log in there,
// so this app never handles their Tradovate password.
export const startTradovateOAuth = (fields) => authedPost("/api/tradovate/oauth/start", fields || {});

export const connectTradovate = (fields) => authedPost("/api/tradovate/connect", { action: "connect", ...fields });
export const disconnectTradovate = (connectionId) => authedPost("/api/tradovate/connect", { action: "disconnect", connectionId });
// No id → sync every connection the user has (used by the on-load auto-sync).
export const syncTradovate = (connectionId) => authedPost("/api/tradovate/sync", connectionId ? { connectionId } : {});

// Every connection the user has, newest last (safe columns only — never creds).
export async function listConnections(userId) {
  try {
    const { data } = await sb
      .from("broker_connections")
      .select("id, broker, env, label, account_id, auth_type, status, last_sync_at, last_error")
      .eq("user_id", userId)
      .order("id", { ascending: true });
    return data || [];
  } catch {
    return [];
  }
}

// Kept for callers that only care whether *any* connection is live.
export async function getBrokerStatus(userId) {
  const list = await listConnections(userId);
  return list.find((c) => c.status === "connected") || list[0] || null;
}
