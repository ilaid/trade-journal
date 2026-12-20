// One full pass through the app in a real browser, against a real database.
//
//   E2E_EMAIL=… E2E_PASSWORD=… node tests/e2e/journey.mjs [--url http://localhost:5173] [--headed]
//
// The credentials belong to a throwaway account — the run writes real rows
// (an account, trades) under that user. Nothing here is mocked: if a save is
// rejected by RLS or a Postgres trigger, this test sees exactly what the
// trader would see.
//
// Every step writes a screenshot to tests/e2e/shots/ so a failure can be
// looked at rather than guessed at.
import { createRequire } from "node:module";
import { mkdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(join(process.cwd(), "package.json"));
const { chromium } = require("playwright");

const here = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(here, "shots");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const BASE = arg("url", "http://localhost:5173");
// Re-runs share the same throwaway user, so the account this run creates needs
// a name of its own — otherwise "edit the first card" edits the wrong account.
const ACC = `E2E ${Date.now().toString().slice(-6)}`;
const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;

if (!EMAIL || !PASSWORD) {
  console.error("Set E2E_EMAIL and E2E_PASSWORD to a throwaway account before running this.");
  process.exit(2);
}

// --- tiny assertion harness ------------------------------------------------
let pass = 0;
const failures = [];
const check = (name, ok, detail) => {
  if (ok) {
    pass++;
    console.log(`  \u2713 ${name}`);
  } else {
    failures.push(name);
    console.log(`  \u2717 ${name}${detail ? ` \u2014 ${detail}` : ""}`);
  }
};
const step = (n) => console.log(`\n\u2500\u2500 ${n} \u2500\u2500`);

// Today, and a weekday inside it, so date-dependent rules are exercised
// against dates the account's own rules can actually judge.
const iso = (d) => d.toISOString().slice(0, 10);
const TODAY = iso(new Date());
const plus = (n) => iso(new Date(Date.now() + n * 86400000));

rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ headless: !argv.includes("--headed") });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

// A console "error" line for a 4xx tells you nothing about which request it
// was, so failing requests are collected from the response events instead and
// judged by URL. Real JavaScript exceptions stay in `errors`.
const errors = [];
page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

const httpFails = [];
page.on("response", (r) => {
  if (r.status() >= 400) httpFails.push({ status: r.status(), method: r.request().method(), url: r.url() });
});

// Nothing in this journey should ever hit a native dialog; if one appears it
// is a failure, so record it instead of hanging the run.
const dialogs = [];
page.on("dialog", async (d) => {
  dialogs.push(d.message());
  await d.dismiss();
});

const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });

// How many trades the database actually holds, read back after a reload. An
// optimistic list can show a trade the server refused, so nothing short of a
// round trip proves a save.
const persistedTrades = async () => {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("text=\ud83d\udccb Trades", { timeout: 20000 });
  await page.locator("text=\ud83d\udccb Trades").first().click();
  await page.waitForTimeout(1800);
  return page.locator(".tr").count();
};
const byText = (t) => page.locator(`text=${t}`).first();
const clickText = async (t) => {
  await byText(t).click();
  await page.waitForTimeout(300);
};
// The form inputs carry no ids, so a field is found by the label above it.
const fieldUnder = (label) => page.locator(`xpath=//*[normalize-space(text())=${JSON.stringify(label)}]/following::input[1]`);
// Always reach for this run's own account card.
const editThisAccount = async () => {
  const card = page.locator(".sc").filter({ hasText: ACC }).first();
  await card.locator('button:has-text("ערוך")').first().click();
  await page.waitForTimeout(700);
};
const fillUnder = async (label, value) => {
  const el = fieldUnder(label);
  await el.waitFor({ state: "visible", timeout: 5000 });
  await el.fill(String(value));
};

try {
  // ---------------------------------------------------------------- sign in
  step("Sign in");
  await page.goto(BASE, { waitUntil: "networkidle" });
  check("the sign-in screen renders", await byText("TradeMethod").isVisible());
  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await shot("01-signin");
  await page.locator("text=Sign In →").click();
  await page.waitForSelector("text=📊 Dashboard", { timeout: 20000 });
  check("the dashboard loads after sign-in", await byText("📊 Dashboard").isVisible());
  await shot("02-dashboard-empty");

  // A brand-new user has no account, so the guard should be asking for one
  // rather than reporting on rules that do not exist.
  const bodyEmpty = await page.locator("body").innerText();
  check("a new user is prompted to set up rules", /החוקים|תיק/.test(bodyEmpty));

  // The account may already hold trades from an earlier run, so every count
  // below is a delta against this baseline rather than an absolute.
  const base = await persistedTrades();
  console.log(`  (baseline: ${base} existing trades)`);
  await clickText("📊 Dashboard");
  await page.waitForTimeout(800);

  // -------------------------------------------------- create a trading account
  step("Create a trading account with self-imposed rules");
  await clickText("💼 תיקים");
  await page.waitForTimeout(500);
  await clickText("+ תיק חדש");
  await page.waitForTimeout(400);

  await fillUnder("שם התיק", ACC);
  await fillUnder("חברה / ברוקר", "E2E");
  await fillUnder("גודל התיק", "25000");
  await fillUnder("יעד רווח", "1500");
  await fillUnder("דראודאון מקסימלי", "1000");
  await fillUnder("מגבלת הפסד יומית ($)", "100");

  // The rules themselves: deliberately tight, so one ordinary-looking trade
  // breaks several of them at once.
  await fillUnder("סיכון מקסימלי לעסקה ($)", "200");
  await fillUnder("מגבלת הפסד שבועית ($)", "300");
  await fillUnder("כמות חוזים מקסימלית", "2");
  await fillUnder("עסקאות מקסימום ליום", "3");
  await fillUnder("עסקאות מקסימום לשבוע", "12");

  await shot("03-account-form");
  await clickText("✓ שמור תיק");
  await page.waitForTimeout(2500);
  const accountsBody = await page.locator("body").innerText();
  check("the account was saved and is listed", accountsBody.includes(ACC), accountsBody.slice(0, 200));
  check("saving raised no alert", dialogs.length === 0, dialogs.join(" | "));

  // New trades are attributed to the active account, and an earlier run may
  // have left a different one active.
  const card = page.locator(".sc").filter({ hasText: ACC }).first();
  const makeActive = card.locator('button:has-text("\u05d4\u05e4\u05d5\u05da \u05dc\u05e4\u05e2\u05d9\u05dc")');
  if (await makeActive.count()) {
    await makeActive.first().click();
    await page.waitForTimeout(1200);
  }
  check("this run's account is the active one", (await card.innerText()).includes("\u05e4\u05e2\u05d9\u05dc"), (await card.innerText()).slice(0, 150));
  await shot("04-account-saved");

  // ------------------------------------------------------- a compliant trade
  step("Log a trade that stays inside every rule");
  await clickText("📊 Dashboard");
  await page.waitForTimeout(800);
  await clickText("+ Trade");
  await page.waitForTimeout(600);

  const addTrade = async ({ date, time, entry, exit, contracts, direction, instrument = "NQ" }) => {
    await page.locator('input[type="date"]').first().fill(date);
    await page.locator('input[type="time"]').first().fill(time);
    await page.locator(`button.pill:has-text("${instrument}")`).first().click();
    await page.locator(`button.pill:has-text("${direction}")`).first().click();
    await fillUnder("Entry Price", entry);
    await fillUnder("Total Contracts", contracts);
    await page.locator('input[placeholder="5010.00"]').first().fill(String(exit));
    await page.waitForTimeout(400);
  };

  await addTrade({ date: TODAY, time: "10:15", entry: 21000, exit: 21010, contracts: 1, direction: "Long" });
  // E-mini NQ: 10 points / 0.25 tick * $5 * 1 contract = $200.
  const pnlText = await page.locator("body").innerText();
  check("the modal computes the right P&L before saving", pnlText.includes("+$200.00"), pnlText.slice(0, 200));
  await shot("05-trade-clean");

  // Walk to the last step and save.
  for (let i = 0; i < 3; i++) {
    await page.locator('button:has-text("Continue →")').first().click().catch(() => {});
    await page.waitForTimeout(250);
  }
  await page.locator("text=✓ Save Trade").first().click();
  await page.waitForTimeout(2500);
  check("the compliant trade saved with no alert", dialogs.length === 0, dialogs.join(" | "));
  check("the modal closed, so the app considers it saved", (await page.locator(".mbox").count()) === 0);
  await shot("06-dashboard-one-trade");

  // The bug this journey exists to catch: a trade that looks saved in the list
  // but was refused by the database. Only a reload settles it.
  const n1 = await persistedTrades();
  check("the trade is really in the database after a reload", n1 === base + 1, `${n1} rows, expected ${base + 1}`);
  await shot("06b-persisted");
  await clickText("📊 Dashboard");
  await page.waitForTimeout(1000);

  // --------------------------------------------------------- a rule-breaking trade
  step("Log a trade that breaks the rules, and read the warning");
  await clickText("+ Trade");
  await page.waitForTimeout(600);
  // 5 contracts against a cap of 2, and a loss far past the $200 risk cap.
  await addTrade({ date: TODAY, time: "10:40", entry: 21000, exit: 20950, contracts: 5, direction: "Long" });
  await page.waitForTimeout(600);
  const warnText = await page.locator("body").innerText();
  check("the modal warns before the trade is even saved", /חריג|חוק|תקרה/.test(warnText), warnText.slice(0, 400));
  check("the warning names the contract cap", /חוזים/.test(warnText));
  // The whole position is 5 contracts, so the loss is 5× a one-lot loss. A
  // blank exit quantity must not quietly price the trade as one contract.
  check("a blank exit quantity prices the whole position", warnText.includes("-$5000.00"), warnText.slice(0, 400));
  await shot("07-trade-breaking-warning");

  for (let i = 0; i < 3; i++) {
    await page.locator('button:has-text("Continue →")').first().click().catch(() => {});
    await page.waitForTimeout(250);
  }
  await page.locator("text=✓ Save Trade").first().click();
  await page.waitForTimeout(2500);
  check("the breaking trade is still allowed to save", dialogs.length === 0, dialogs.join(" | "));
  const n2 = await persistedTrades();
  check("both trades survive a reload", n2 === base + 2, `${n2} rows, expected ${base + 2}`);
  await page.locator("text=\ud83d\udcca Dashboard").first().click();
  await page.waitForTimeout(1200);
  await shot("08-dashboard-breached");

  const guardText = await page.locator("body").innerText();
  check("the dashboard guard reports the breach", /חריג|חרגה|חרגו/.test(guardText), guardText.slice(0, 400));

  // ------------------------------------------------------------- trades report
  step("The trades tab as a report");
  await clickText("📋 Trades");
  await page.waitForTimeout(1200);
  const tradesText = await page.locator("body").innerText();
  check("the rows are listed", (await page.locator(".tr").count()) === base + 2, `${await page.locator(".tr").count()} rows`);
  check("the summary strip shows a win rate", /הצלחה|%/.test(tradesText));
  await shot("09-trades-report");

  // ------------------------------------------------------------ discipline report
  step("The discipline report in the coach tab");
  await clickText("🧠 מאמן AI");
  await page.waitForTimeout(1500);
  const coachText = await page.locator("body").innerText();
  check("the discipline report renders", /משמעת/.test(coachText), coachText.slice(0, 300));
  check("it counts the clean trades", /%/.test(coachText));
  await shot("10-discipline");

  // ------------------------------------------------------------------ the lock
  step("Lock the rules, then try to loosen one");
  await clickText("💼 תיקים");
  await page.waitForTimeout(900);
  await editThisAccount();
  await page.waitForTimeout(700);
  await page.locator('input[type="date"]').last().fill(plus(14));
  await shot("11-lock-set");
  await clickText("✓ שמור תיק");
  await page.waitForTimeout(2500);
  const lockedCard = await page.locator(".sc").filter({ hasText: ACC }).first().innerText();
  check("the account card shows the lock and its date", lockedCard.includes(plus(14)), lockedCard.slice(0, 200));
  await shot("12-locked");

  // Now the real question: can the trader talk their way out of it?
  await editThisAccount();
  await page.waitForTimeout(700);
  const lockBanner = await page.locator("body").innerText();
  check("the form says the rules are locked", /נעול/.test(lockBanner), lockBanner.slice(0, 300));
  await fillUnder("כמות חוזים מקסימלית", "10"); // 2 → 10 is a loosening
  await shot("13-attempt-loosen");
  await clickText("✓ שמור תיק");
  await page.waitForTimeout(2500);
  const refusal = [...dialogs].join(" | ");
  check("the database refuses to loosen a locked rule", /נעול|RULES_LOCKED|להחמיר/.test(refusal), refusal || "no dialog appeared");
  await shot("14-refused");

  // And the stored value must be unchanged, not merely the message shown.
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  await clickText("💼 תיקים");
  await page.waitForTimeout(1200);
  await editThisAccount();
  await page.waitForTimeout(800);
  const stored = await fieldUnder("כמות חוזים מקסימלית").inputValue();
  check("the stored cap is still 2 after the refusal", stored === "2", `got "${stored}"`);
  await shot("15-cap-unchanged");

  // Tightening the same rule must still work while locked.
  await fillUnder("כמות חוזים מקסימלית", "1");
  dialogs.length = 0;
  await clickText("✓ שמור תיק");
  await page.waitForTimeout(2500);
  check("tightening a locked rule is still allowed", dialogs.length === 0, dialogs.join(" | "));
  await shot("16-tightened");

  // ------------------------------------------------------------- CSV fills import
  step("Import a broker fills export");
  await clickText("\ud83d\udcca Dashboard");
  await page.waitForTimeout(900);

  // The committed fixture would look like a duplicate on a second run, so the
  // file this run imports is the same shape with prices and order ids of its
  // own. The duplicate guard is then tested deliberately, below.
  const tag = Date.now().toString().slice(-5);
  const off = Number(tag.slice(-2));
  const csv = join(tmpdir(), `tm-fills-${tag}.csv`);
  writeFileSync(
    csv,
    readFileSync(join(here, "..", "fixtures", "fills.csv"), "utf8")
      .split("\n")
      .map((line, i) => {
        if (i === 0 || !line.trim()) return line;
        const c = line.split(",");
        c[4] = String(Number(c[4]) + off); // a price no earlier run used
        c[6] = `${c[6]}-${tag}`; // and an order id of its own
        return c.join(",");
      })
      .join("\n")
  );

  const runImport = async () => {
    await clickText("\u2191 Import");
    await page.waitForTimeout(600);
    await page.locator('input[type="file"]').setInputFiles(csv);
    await page.waitForTimeout(1800);
  };

  await runImport();
  const mapText = await page.locator("body").innerText();
  check("the columns are recognised without help", /\u05d6\u05d9\u05d4\u05d9\u05ea\u05d9 \u05d0\u05ea \u05d4\u05e2\u05de\u05d5\u05d3\u05d5\u05ea/.test(mapText), mapText.slice(0, 300));
  check("the Hebrew in that panel is real text, not escape codes", !/\\u05/.test(mapText), mapText.slice(0, 200));
  check("the file is recognised as fills rather than finished trades", /fills/i.test(mapText), mapText.slice(0, 300));
  await shot("17-import-mapping");

  await page.locator('button:has-text("Preview")').first().click();
  await page.waitForTimeout(1600);
  const prevText = await page.locator("body").innerText();
  // Six fills fold into two round trips; the third position is still open and
  // must not be invented into a trade.
  check("six fills fold into exactly two round trips", /preview \(2 of 2 selected\)/i.test(prevText), (prevText.match(/preview \([^\n]*/i) || ["no preview line"])[0]);
  await shot("18-import-preview");

  await page.locator('button:has-text("Import 2 trades")').first().click();
  await page.waitForTimeout(5000);
  const doneText = await page.locator("body").innerText();
  check("the import reports what it actually saved", /Imported 2 trades/.test(doneText), (doneText.match(/Imported[^\n]*/) || ["no result line"])[0]);
  check("no row was quietly dropped", !/\u05e0\u05d3\u05d7\u05d5/.test(doneText));
  await shot("19-import-done");
  await page.locator('button:has-text("Done")').first().click();
  await page.waitForTimeout(1200);

  // The same file again: every row is already in the journal, so nothing
  // should be selected and nothing imported.
  await runImport();
  await page.locator('button:has-text("Preview")').first().click();
  await page.waitForTimeout(1600);
  const dupText = await page.locator("body").innerText();
  check("re-importing the same file selects nothing", /preview \(0 of 2 selected\)/i.test(dupText), (dupText.match(/preview \([^\n]*/i) || ["no preview line"])[0]);
  check("and the rows are marked as possible duplicates", /possible duplicate/.test(dupText));
  await shot("19b-duplicates");
  await page.locator('button:has-text("\u00d7")').first().click().catch(() => {});
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(800);

  const n3 = await persistedTrades();
  check("the imported trades are in the database too", n3 === base + 4, `${n3} rows, expected ${base + 4}`);
  await shot("20-after-import");

  // --------------------------------------------------------------- console health
  step("Browser console and network");
  const real = errors.filter((e) => !/favicon|ERR_BLOCKED|Download the React DevTools/i.test(e));
  check("no JavaScript errors during the journey", real.length === 0, real.slice(0, 3).join(" | "));

  // Two kinds of failure are expected and only these two: the serverless /api
  // routes do not exist under `vite dev`, and the locked-rule update is meant
  // to be refused (PostgREST answers 400). Anything else is a real fault.
  const unexpected = httpFails.filter(
    (f) => !/\/api\//.test(f.url) && !(f.status === 400 && f.method === "PATCH" && /\/rest\/v1\/accounts/.test(f.url)) && !/favicon/.test(f.url)
  );
  check("no unexpected failing requests", unexpected.length === 0, unexpected.slice(0, 3).map((f) => `${f.status} ${f.method} ${f.url.slice(0, 90)}`).join(" | "));
  check(
    "the refused update really was rejected by the server",
    httpFails.some((f) => f.status === 400 && f.method === "PATCH" && /\/rest\/v1\/accounts/.test(f.url)),
    "no 400 from the accounts table — the lock may not have been enforced"
  );
} catch (e) {
  failures.push(`threw: ${e.message}`);
  console.log(`\n\u2717 threw: ${e.message}`);
  await shot("99-crash").catch(() => {});
} finally {
  await browser.close();
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) console.log("failed:", failures.join(" | "));
console.log(`screenshots: ${SHOTS}`);
process.exit(failures.length ? 1 : 0);
