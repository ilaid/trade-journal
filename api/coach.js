// Turn a trader's own statistics into coaching notes.
//
// POST /api/coach   (Authorization: Bearer <supabase access token>)
//   body: { stats }  →  { insights: [{ title, finding, action, severity }] }
//
// The caller computes every number (src/lib/coachStats.js) and the model only
// interprets them. Letting an LLM add up P&L produces confident wrong figures,
// which in a trading journal is worse than saying nothing.
import { userFromRequest } from "./_lib/auth.js";

const CANDIDATES = [process.env.GROQ_COACH_MODEL, "llama-3.3-70b-versatile", "llama-3.1-8b-instant"].filter(Boolean);

const SYSTEM = `אתה מאמן מסחר ותיק שמדבר עברית. אתה מקבל סטטיסטיקה אמיתית של סוחר פיוצ'רס ומחזיר תובנות.

כללים מוחלטים:
- אל תמציא מספרים. השתמש רק במספרים שקיבלת.
- אם מדגם קטן מדי כדי להסיק ממנו, אמור זאת במפורש במקום להסיק.
- כל תובנה חייבת להצביע על מספר קונקרטי מהנתונים ועל פעולה אחת ברורה.
- דבר ישירות ובכבוד, בלי חנופה ובלי דרמה. בלי אימוג'י.

החזר JSON בלבד, ללא טקסט נוסף, במבנה:
{"insights":[{"title":"כותרת קצרה","finding":"מה הנתונים מראים, עם המספר","action":"מה לעשות בפועל","severity":"high|medium|low"}]}

בין 3 ל-5 תובנות. severity גבוה = דפוס שעולה כסף עכשיו.`;

async function groq(model, messages) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: 2048, response_format: { type: "json_object" } }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message || `Groq HTTP ${res.status}`);
  return j?.choices?.[0]?.message?.content || "";
}

async function availableModels() {
  try {
    const r = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` } });
    const j = await r.json();
    return (j?.data || []).map((m) => m.id);
  } catch {
    return [];
  }
}

function parseLoose(text) {
  if (!text) return null;
  let s = String(text).replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  s = s.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });

  // Authenticated so this cannot be used as an open proxy to our Groq key.
  const userId = await userFromRequest(req);
  if (!userId) return res.status(401).json({ error: "Not authenticated" });

  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ error: "המאמן לא מוגדר עדיין — חסר GROQ_API_KEY במשתני הסביבה בשרת." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  const stats = body?.stats;
  if (!stats || typeof stats !== "object") return res.status(400).json({ error: "Missing stats" });
  if (!stats.overall?.trades) return res.status(400).json({ error: "אין מספיק עסקאות לניתוח." });

  const messages = [
    { role: "system", content: SYSTEM },
    { role: "user", content: `הנה הסטטיסטיקה שלי:\n\n${JSON.stringify(stats, null, 1)}` },
  ];

  let lastErr;
  for (const model of CANDIDATES) {
    try {
      const out = await groq(model, messages);
      const parsed = parseLoose(out);
      const insights = Array.isArray(parsed?.insights) ? parsed.insights : null;
      if (insights?.length) return res.status(200).json({ ok: true, model, insights });
      lastErr = new Error("המודל החזיר תשובה שלא ניתן לפענח.");
    } catch (e) {
      lastErr = e;
      // Only move on when the model itself is the problem; a key or quota
      // error will fail the same way on every candidate.
      if (!/exist|access|not found|decommission|deprecat|model/i.test(String(e.message))) break;
    }
  }

  const avail = await availableModels();
  return res.status(502).json({
    error: `${lastErr?.message || "no model worked"}${avail.length ? ` — מודלים זמינים למפתח שלך: ${avail.slice(0, 12).join(", ")}` : ""}`,
  });
}
