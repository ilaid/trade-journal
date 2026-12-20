import { sb } from "./supabase";
import { buildCoachStats } from "./coachStats";

// Ask the server to interpret statistics we computed here. The numbers travel
// with the request; the model never sees raw trades.
export async function askCoach(trades) {
  const stats = buildCoachStats(trades);
  if (!stats) throw new Error("אין עסקאות לנתח.");

  const { data } = await sb.auth.getSession();
  const token = data?.session?.access_token;
  const res = await fetch("/api/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ stats }),
  });
  let json;
  try {
    json = await res.json();
  } catch {
    json = {};
  }
  if (!res.ok) throw new Error(json.error || `הבקשה נכשלה (${res.status})`);
  return { insights: json.insights || [], stats };
}

export { buildCoachStats };
