// Minimal Tradovate REST client (Access Track) for the real-execution importer.
//
// Docs: https://api.tradovate.com  ·  base https://{live|demo}.tradovateapi.com/v1
// We only need auth + reading closed trades (fillPair/list joined with fill/list)
// and mapping contractId -> symbol. Files under api/_lib are not Vercel routes.

const base = (env) => `https://${env === "live" ? "live" : "demo"}.tradovateapi.com/v1`;

async function call(env, path, { token, body, method } = {}) {
  const res = await fetch(base(env) + path, {
    method: method || (body ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!res.ok) throw new Error(`Tradovate ${path} ${res.status}: ${json.errorText || json.message || text}`);
  return json;
}

// Exchange credentials for an access token. Surfaces the two common non-token
// responses: an error, or a rate-limit "penalty" ticket.
export async function accessToken(creds, env) {
  const j = await call(env, "/auth/accessTokenRequest", {
    body: {
      name: creds.name,
      password: creds.password,
      appId: creds.appId,
      appVersion: creds.appVersion || "1.0",
      cid: creds.cid != null && creds.cid !== "" ? Number(creds.cid) : undefined,
      sec: creds.sec,
      deviceId: creds.deviceId || "trademethod-server",
    },
  });
  if (j["p-ticket"]) throw new Error(`Tradovate rate-limit: retry in ${j["p-time"] || "?"}s (penalty ticket).`);
  if (j.errorText) throw new Error(j.errorText);
  if (!j.accessToken) throw new Error("No access token returned — check that API Access is enabled on the account.");
  return { accessToken: j.accessToken, expiresAt: j.expirationTime || null };
}

export async function renew(token, env) {
  const j = await call(env, "/auth/renewAccessToken", { token });
  return { accessToken: j.accessToken || token, expiresAt: j.expirationTime || null };
}

export const listAccounts = (token, env) => call(env, "/account/list", { token });
export const listFillPairs = (token, env) => call(env, "/fillPair/list", { token });
export const listFills = (token, env) => call(env, "/fill/list", { token });
export const contractItem = (token, env, id) => call(env, `/contract/item?id=${id}`, { token });

// ── OAuth (Access Track) ─────────────────────────────────────────────────────
// The trader logs in on a NinjaTrader-hosted page, so we never see their
// password. Our own client id/secret authorise every end user.
// Docs: partner.ninjatrader.com → Setting Up OAuth.

const AUTHORIZE_HOST = (env) => (env === "live" ? "https://trader.tradovate.com" : "https://trader.staging.ninjatrader.dev");
const TOKEN_URL = (env) =>
  env === "live" ? "https://live.tradovateapi.com/v1/auth/oauthtoken" : "https://live-api.staging.ninjatrader.dev/v1/auth/oauthtoken";

export function authorizeUrl({ clientId, redirectUri, state, env }) {
  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, state });
  return `${AUTHORIZE_HOST(env)}/oauth?${q.toString()}`;
}

// This endpoint answers 200 even for errors, so the body is what decides.
async function tokenCall(env, body) {
  const res = await fetch(TOKEN_URL(env), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`Tradovate oauthtoken ${res.status}: ${text.slice(0, 200)}`);
  }
  if (j.error) throw new Error(j.error_description || j.error);
  if (!j.access_token) throw new Error("No access token returned from Tradovate.");

  const now = Date.now();
  // Read the lifetimes from the response rather than assuming them.
  const secs = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token || null,
    expiresAt: new Date(now + secs(j.expires_in, 4800) * 1000).toISOString(),
    refreshExpiresAt: j.refresh_token ? new Date(now + secs(j.refresh_token_expires_in, 93600) * 1000).toISOString() : null,
  };
}

export const exchangeCode = ({ code, redirectUri, clientId, clientSecret, env }) =>
  tokenCall(env, { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: clientId, client_secret: clientSecret });

// Each refresh returns a NEW pair — the caller must store the latest one.
export const refreshOAuth = ({ refreshToken, clientId, clientSecret, env }) =>
  tokenCall(env, { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret });

// Who the token belongs to — best effort, used to label the connection and to
// keep the same login from being connected twice.
export async function me(token, env) {
  try {
    return await call(env, "/auth/me", { token });
  } catch {
    return null;
  }
}
