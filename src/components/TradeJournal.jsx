import { useState, useEffect, useCallback } from "react";
import { sb } from "../lib/supabase";
import { DEFAULT_TAGS, TCOLORS, BP } from "../lib/constants";
import { gs, lp, calcRR, todayStr, nowTime, wk, mk, tPnL, be, exitQty, BLANK } from "../lib/calc";
import { exportCSV } from "../lib/csv";
import { loadInstruments, pickContract } from "../lib/instruments";
import { loadSettings, saveSetting } from "../lib/settings";
import { deleteAllScreenshotsForTrade } from "../lib/screenshots";
import ThemeToggle from "./ThemeToggle";
import DayPopup from "./DayPopup";
import TradeModal from "./TradeModal";
import TagModal from "./TagModal";
import ImportModal from "./ImportModal";
import Dashboard from "./tabs/Dashboard";
import Calendar from "./tabs/Calendar";
import TradesList from "./tabs/TradesList";
import Analytics from "./tabs/Analytics";
import Setups from "./tabs/Setups";
import Playbook from "./tabs/Playbook";
import Settings from "./tabs/Settings";
import Coach from "./tabs/Coach";
import BacktestArea from "./tabs/BacktestArea";
import InvestingArea from "./tabs/InvestingArea";
import { syncTradovate } from "../lib/broker";
import AccountsTab from "./tabs/Accounts";
import AccountStatus from "./AccountStatus";
import RuleGuard from "./RuleGuard";
import { listAccounts, createAccount, updateAccount, deleteAccount, getActiveAccount, setActiveAccount, assignUnassignedTrades } from "../lib/accounts";

const TRADE_SELECT = `
  id, user_id, is_historical, trade_date, trade_time, instrument_id, contract_id,
  direction, entry_price, total_contracts, stop_loss, take_profit, risk_reward, pnl,
  emotion_before, emotion_during, followed_plan, mistakes, events, what_went_well,
  what_to_improve, notes, source, broker, external_id, backtest_folder_id, account_id,
  instruments(symbol),
  trade_exits(id, exit_price, contracts, pnl, exit_order),
  trade_tags(tags(id, name, color))
`;

function hydrateTrade(row) {
  return {
    id: row.id,
    isHistorical: row.is_historical,
    backtestFolderId: row.backtest_folder_id ?? null,
    accountId: row.account_id ?? null,
    date: row.trade_date,
    time: row.trade_time ? String(row.trade_time).slice(0, 5) : "",
    instrument: row.instruments?.symbol,
    contractTypeId: row.contract_id,
    direction: row.direction,
    entryPrice: String(row.entry_price),
    totalContracts: String(row.total_contracts),
    exits: (row.trade_exits || [])
      .slice()
      .sort((a, b) => a.exit_order - b.exit_order)
      .map((e) => ({ id: e.id, exitPrice: String(e.exit_price), contracts: String(e.contracts), pnl: Number(e.pnl) })),
    sl: row.stop_loss != null ? String(row.stop_loss) : "",
    tp: row.take_profit != null ? String(row.take_profit) : "",
    rr: row.risk_reward != null ? Number(row.risk_reward) : null,
    tags: (row.trade_tags || []).map((tt) => tt.tags?.name).filter(Boolean),
    events: row.events || [],
    emotion_before: row.emotion_before || "",
    emotion_during: row.emotion_during || "",
    followed_plan: row.followed_plan,
    mistakes: row.mistakes || [],
    what_went_well: row.what_went_well || "",
    what_to_improve: row.what_to_improve || "",
    notes: row.notes || "",
    pnl: Number(row.pnl),
    source: row.source,
    broker: row.broker,
    externalId: row.external_id,
  };
}

export default function TradeJournal({ user, onSignOut }) {
  const [trades, setTradesState] = useState([]);
  const [tags, setTagsState] = useState([]);
  const [dayNotes, setDayNotes] = useState({});
  const [CT, setCT] = useState({});
  const [INST, setINST] = useState([]);
  const [instrumentMeta, setInstrumentMeta] = useState({});
  const [dbLoading, setDbLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [tab, setTab] = useState("dashboard");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(null);
  const [step, setStep] = useState(1);
  const [closing, setClosing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [newTag, setNewTag] = useState({ name: "", color: TCOLORS[0] });
  const [editId, setEditId] = useState(null);
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [dayPopup, setDayPopup] = useState(null);
  const [backtestOpen, setBacktestOpen] = useState(false);
  const [investOpen, setInvestOpen] = useState(false);
  const [dayNoteVal, setDayNoteVal] = useState("");
  const [monthlyGoal, setMonthlyGoal] = useState(1000);
  const [accounts, setAccounts] = useState([]);
  const [activeAccountId, setActiveAccountId] = useState(null);

  useEffect(() => {
    loadSettings(user.id).then((s) => {
      if (Number.isFinite(s.monthlyGoal) && s.monthlyGoal > 0) setMonthlyGoal(s.monthlyGoal);
    });
  }, [user.id]);

  // Trading accounts + which one new trades are attributed to.
  useEffect(() => {
    (async () => {
      try {
        const [list, active] = await Promise.all([listAccounts(user.id), getActiveAccount(user.id)]);
        setAccounts(list);
        // The stored id can outlive the account it names — deleted on another
        // device, or from the accounts tab in a different tab of this browser.
        // Left as-is, every new trade would quietly fail its foreign key.
        const valid = list.some((a) => a.id === active) ? active : list[0]?.id ?? null;
        setActiveAccountId(valid);
        if (valid !== active) await setActiveAccount(user.id, valid);
      } catch {
        // table not migrated yet — the panel simply shows the empty state
      }
    })();
  }, [user.id]);

  const refreshAccounts = async () => setAccounts(await listAccounts(user.id));

  const chooseAccount = async (id) => {
    setActiveAccountId(id);
    await setActiveAccount(user.id, id);
  };

  const addAccount = async (a) => {
    const created = await createAccount(user.id, a);
    await refreshAccounts();
    if (!activeAccountId) await chooseAccount(created.id);
  };

  const editAccount = async (id, a) => {
    await updateAccount(user.id, id, a);
    await refreshAccounts();
  };

  const removeAccount = async (a) => {
    if (!window.confirm(`למחוק את התיק "${a.name}"? העסקאות יישמרו אך לא ישויכו לתיק.`)) return;
    await deleteAccount(user.id, a.id);
    if (activeAccountId === a.id) await chooseAccount(null);
    await refreshAccounts();
  };

  // Attach trades that pre-date the accounts feature to a chosen account.
  const adoptTrades = async (a) => {
    const count = (trades || []).filter((t) => !t.accountId && !t.backtestFolderId).length;
    if (!count) return;
    if (!window.confirm(`לשייך ${count} עסקאות ללא תיק אל "${a.name}"?`)) return;
    try {
      await assignUnassignedTrades(user.id, a.id);
      setTradesState((ts) => ts.map((t) => (!t.accountId && !t.backtestFolderId ? { ...t, accountId: a.id } : t)));
    } catch (e) {
      alert("השיוך נכשל: " + (e.message || e));
    }
  };

  const saveGoal = (v) => {
    setMonthlyGoal(v);
    saveSetting(user.id, "monthlyGoal", v);
  };

  useEffect(() => {
    const load = async () => {
      setDbLoading(true);
      try {
        const [{ CT: ct, INST: inst, META: meta }, { data: tradeRows, error: tradesErr }, { data: tagRows, error: tagsErr }, { data: noteRows }] = await Promise.all([
          loadInstruments(),
          sb.from("trades").select(TRADE_SELECT).eq("user_id", user.id).order("trade_date", { ascending: false }),
          sb.from("tags").select("*").eq("user_id", user.id).order("name"),
          sb.from("day_notes").select("*").eq("user_id", user.id),
        ]);
        if (tradesErr) throw tradesErr;
        if (tagsErr) throw tagsErr;

        setCT(ct);
        setINST(inst);
        setInstrumentMeta(meta);
        setTradesState((tradeRows || []).map(hydrateTrade));

        if (!tagRows || tagRows.length === 0) {
          const { data: seeded } = await sb
            .from("tags")
            .insert(DEFAULT_TAGS.map((t) => ({ ...t, user_id: user.id })))
            .select();
          setTagsState(seeded || []);
        } else {
          setTagsState(tagRows);
        }

        if (noteRows) {
          const notes = {};
          noteRows.forEach((r) => {
            notes[r.date] = r.note;
          });
          setDayNotes(notes);
        }
      } catch (e) {
        console.error(e);
      }
      setDbLoading(false);
    };
    load();
  }, [user.id]);

  // Auto-import from a connected broker (Tradovate) on load: pull newly-closed
  // trades in the background, then refresh the list if anything came in.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Most users have no broker connected. Asking the database first costs
        // one indexed row read; calling the endpoint regardless costs a
        // serverless invocation on every single page load.
        const { count } = await sb
          .from("broker_connections")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("status", "connected");
        if (!count || cancelled) return;

        const r = await syncTradovate();
        const imported = (r.results || []).reduce((s, x) => s + (x.imported || 0), 0);
        if (!cancelled && imported > 0) {
          const { data } = await sb.from("trades").select(TRADE_SELECT).eq("user_id", user.id).order("trade_date", { ascending: false });
          if (!cancelled && data) setTradesState(data.map(hydrateTrade));
        }
      } catch {
        // best-effort — not connected / offline; ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  useEffect(() => {
    if (!dbLoading && !form) setForm(BLANK(CT, INST));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbLoading]);

  const tagIdByName = Object.fromEntries(tags.map((t) => [t.name, t.id]));
  const instrumentIdBySymbol = Object.fromEntries(Object.entries(instrumentMeta).map(([sym, m]) => [sym, m.id]));

  const saveTradeToSupabase = async (tradeForm, totalPnL) => {
    setSyncing(true);
    try {
      const payload = {
        p_id: tradeForm.id,
        p_is_historical: tradeForm.isHistorical,
        p_trade_date: tradeForm.date,
        p_trade_time: tradeForm.time || null,
        p_instrument_id: instrumentIdBySymbol[tradeForm.instrument],
        p_contract_id: tradeForm.contractTypeId,
        p_direction: tradeForm.direction,
        p_entry_price: parseFloat(tradeForm.entryPrice),
        p_total_contracts: parseFloat(tradeForm.totalContracts),
        p_stop_loss: tradeForm.sl ? parseFloat(tradeForm.sl) : null,
        p_take_profit: tradeForm.tp ? parseFloat(tradeForm.tp) : null,
        p_risk_reward: tradeForm.rr,
        p_pnl: totalPnL,
        p_emotion_before: tradeForm.emotion_before || null,
        p_emotion_during: tradeForm.emotion_during || null,
        p_followed_plan: tradeForm.followed_plan,
        p_mistakes: tradeForm.mistakes,
        p_events: tradeForm.events,
        p_what_went_well: tradeForm.what_went_well || null,
        p_what_to_improve: tradeForm.what_to_improve || null,
        p_notes: tradeForm.notes || null,
        p_source: tradeForm.source || "manual",
        p_broker: tradeForm.broker || null,
        p_external_id: tradeForm.externalId || null,
        // A blank quantity used to reach Postgres as NaN → null, which the
        // not-null constraint refused; a single exit closes the whole position.
        p_exits: tradeForm.exits
          .filter((e) => e.exitPrice !== "" && e.exitPrice != null)
          .map((e) => ({
            exit_price: parseFloat(e.exitPrice),
            contracts: parseFloat(exitQty(e, tradeForm)) || 1,
            pnl: e.pnl || 0,
          })),
        p_tag_ids: (tradeForm.tags || []).map((name) => tagIdByName[name]).filter(Boolean),
      };
      const { error } = await sb.rpc("save_trade", payload);
      if (error) throw error;
      // save_trade doesn't touch these columns; set them after the RPC.
      const extra = {};
      if (tradeForm.backtestFolderId) extra.backtest_folder_id = tradeForm.backtestFolderId;
      if (tradeForm.accountId !== undefined) extra.account_id = tradeForm.accountId ?? null;
      if (Object.keys(extra).length) {
        // Ignoring this error used to leave a trade saved but unattached to its
        // account, so the rule guard and the discipline report never saw it.
        const { error: extraError } = await sb.from("trades").update(extra).eq("id", tradeForm.id).eq("user_id", user.id);
        if (extraError) {
          const e = new Error(`העסקה נשמרה אבל לא שויכה לתיק: ${extraError.message}`);
          e.savedButUnattached = true;
          throw e;
        }
      }
    } catch (e) {
      console.error("Failed to save trade:", e);
      throw e;
    } finally {
      setSyncing(false);
    }
  };

  const deleteSupa = async (id) => {
    setSyncing(true);
    try {
      await deleteAllScreenshotsForTrade(id);
      await sb.from("trades").delete().eq("id", id).eq("user_id", user.id);
    } finally {
      setSyncing(false);
    }
  };

  const setTrades = useCallback((fn) => setTradesState((prev) => (typeof fn === "function" ? fn(prev) : fn)), []);

  const addTag = async () => {
    if (!newTag.name.trim()) return;
    const { data, error } = await sb
      .from("tags")
      .insert({ user_id: user.id, name: newTag.name.trim(), color: newTag.color })
      .select()
      .single();
    if (error) {
      console.error("Failed to create tag:", error);
      return;
    }
    setTagsState((ts) => [...ts, data]);
    setNewTag({ name: "", color: TCOLORS[0] });
  };

  const deleteTag = async (id) => {
    setTagsState((ts) => ts.filter((t) => t.id !== id));
    await sb.from("tags").delete().eq("id", id).eq("user_id", user.id);
  };

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!form) return;
    const spec = gs(CT, form.instrument, form.contractTypeId);
    const exits = form.exits.map((l) => ({ ...l, pnl: lp(form.entryPrice, l.exitPrice, exitQty(l, form), spec, form.direction) }));
    const rr = calcRR(form.entryPrice, form.sl, form.tp, form.direction);
    setForm((f) => ({ ...f, exits, rr }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form?.entryPrice, form?.sl, form?.tp, form?.direction, form?.instrument, form?.contractTypeId, form?.totalContracts]);

  const updateExit = (idx, key, val) => {
    const spec = gs(CT, form.instrument, form.contractTypeId);
    setForm((f) => {
      const exits = f.exits.map((l, i) => {
        if (i !== idx) return l;
        const u = { ...l, [key]: val };
        u.pnl = lp(f.entryPrice, u.exitPrice, exitQty(u, f), spec, f.direction);
        return u;
      });
      return { ...f, exits };
    });
  };
  const addExit = () => setForm((f) => ({ ...f, exits: [...f.exits, be()] }));
  const removeExit = (idx) => setForm((f) => ({ ...f, exits: f.exits.filter((_, i) => i !== idx) }));
  const totalPnL_form = form ? form.exits.reduce((s, l) => s + (l.pnl || 0), 0) : 0;
  const usedContracts = form ? form.exits.reduce((s, l) => s + (parseFloat(exitQty(l, form)) || 0), 0) : 0;
  const contractsOk = !form || usedContracts === 0 || Math.abs(usedContracts - (parseFloat(form.totalContracts) || 0)) < 0.001;

  const openAdd = () => {
    setForm({ ...BLANK(CT, INST), date: todayStr(), time: nowTime(), accountId: activeAccountId });
    setStep(1);
    setEditId(null);
    setModal("add");
  };
  // Add a trade directly into a backtest folder (historical entry, folder-scoped).
  // Default the date to today so the trade always saves; it can be changed after.
  const openFolderTrade = (folderId) => {
    setForm({ ...BLANK(CT, INST), date: todayStr(), time: nowTime(), isHistorical: true, backtestFolderId: folderId });
    setStep(1);
    setEditId(null);
    setModal("add");
  };
  const openEdit = (t) => {
    const exits = t.exits?.length > 0 ? t.exits : [{ id: crypto.randomUUID(), exitPrice: t.exitPrice || "", contracts: t.contracts || "", pnl: t.pnl }];
    setForm({ ...BLANK(CT, INST), ...t, exits, tp: t.tp || "", events: t.events || [] });
    setStep(1);
    setEditId(t.id);
    setModal("add");
  };
  const closeModal = () => {
    setClosing(true);
    setTimeout(() => {
      setModal(null);
      setClosing(false);
    }, 280);
  };

  const saveTrade = async () => {
    const trade = { ...form, id: editId || Date.now(), pnl: totalPnL_form };
    // The list updates at once so the app feels immediate, but a trade that the
    // database refused must not be left sitting there looking saved: a journal
    // that quietly loses a trade is worse than one that refuses it loudly.
    const before = trades;
    setSaveError("");
    if (editId) setTrades((ts) => ts.map((t) => (t.id === editId ? trade : t)));
    else setTrades((ts) => [trade, ...ts].sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)));
    try {
      await saveTradeToSupabase(trade, totalPnL_form);
    } catch (e) {
      setTradesState(before);
      setSaveError(e?.message || String(e));
      return; // keep the modal open so nothing the trader typed is lost
    }
    closeModal();
  };

  const importTrades = async (normalizedRows, broker) => {
    setSyncing(true);
    const imported = [];
    const failed = [];
    for (const row of normalizedRows) {
      const contract = pickContract(CT, row.instrument, row._micro);
      if (!contract) continue;
      const spec = contract;
      // A fills import arrives already split into partial exits; anything else
      // is a single round trip. Either way the money is computed here, once.
      const legs = (row.exits?.length ? row.exits : [{ exitPrice: row.exitPrice, contracts: row.contracts, pnl: row.pnl }]).map((e) => ({
        id: crypto.randomUUID(),
        exitPrice: String(e.exitPrice),
        contracts: String(e.contracts),
        pnl: e.pnl ?? lp(row.entryPrice, e.exitPrice, e.contracts, spec, row.direction) ?? 0,
      }));
      const pnl = legs.reduce((s, e) => s + e.pnl, 0);
      const tradeId = Date.now() + Math.floor(Math.random() * 1000);
      const trade = {
        id: tradeId,
        isHistorical: true,
        date: row.date,
        time: row.time || "",
        instrument: row.instrument,
        contractTypeId: contract.id,
        direction: row.direction,
        entryPrice: String(row.entryPrice),
        totalContracts: String(row.contracts),
        exits: legs,
        sl: "",
        tp: "",
        rr: null,
        tags: [],
        events: [],
        emotion_before: "",
        emotion_during: "",
        followed_plan: null,
        mistakes: [],
        what_went_well: "",
        what_to_improve: "",
        notes: row.notes || "",
        pnl,
        source: "import",
        broker,
        externalId: row.externalId,
        accountId: activeAccountId,
      };
      try {
        await saveTradeToSupabase(trade, pnl);
        imported.push(trade);
      } catch (e) {
        console.error("Import row failed:", row, e);
        failed.push(String(e?.message || e));
      }
    }
    setTrades((ts) => [...imported, ...ts].sort((a, b) => b.date.localeCompare(a.date) || (b.time || "").localeCompare(a.time || "")));
    setSyncing(false);
    // Rows the database refused have to be reported, not just logged: a green
    // "imported 3" after handing over 10 rows is a lie by omission.
    return { imported: imported.length, failed: failed.length, reason: failed[0] || null };
  };

  const deleteTrade = async (id) => {
    setTrades((ts) => ts.filter((t) => t.id !== id));
    await deleteSupa(id);
  };
  const toggleMistake = (m) => set("mistakes", form.mistakes.includes(m) ? form.mistakes.filter((x) => x !== m) : [...form.mistakes, m]);
  const toggleTag = (name) => set("tags", form.tags.includes(name) ? form.tags.filter((x) => x !== name) : [...form.tags, name]);
  const toggleEvent = (eid) => set("events", form.events.includes(eid) ? form.events.filter((x) => x !== eid) : [...form.events, eid]);

  const saveDayNote = async (date, note) => {
    const updated = { ...dayNotes };
    if (note.trim()) updated[date] = note.trim();
    else delete updated[date];
    setDayNotes(updated);
    if (note.trim()) await sb.from("day_notes").upsert({ user_id: user.id, date, note: note.trim() });
    else await sb.from("day_notes").delete().eq("user_id", user.id).eq("date", date);
  };

  const navMonth = (delta) => {
    let m = calMonth + delta,
      y = calYear;
    if (m > 11) {
      m = 0;
      y++;
    }
    if (m < 0) {
      m = 11;
      y--;
    }
    setCalMonth(m);
    setCalYear(y);
  };

  // The live journal excludes trades that live inside a backtest folder.
  const journalTrades = trades.filter((t) => !t.backtestFolderId);
  const pnls = journalTrades.map(tPnL);
  const wins = pnls.filter((p) => p > 0).length;
  const totalAll = pnls.reduce((a, b) => a + b, 0);
  const winRate = journalTrades.length ? Math.round((wins / journalTrades.length) * 100) : 0;
  const grossW = pnls.filter((p) => p > 0).reduce((a, b) => a + b, 0);
  const grossL = Math.abs(pnls.filter((p) => p < 0).reduce((a, b) => a + b, 0));
  const byDay = journalTrades.reduce((acc, t) => {
    acc[t.date] = (acc[t.date] || 0) + tPnL(t);
    return acc;
  }, {});
  const byWeek = journalTrades.reduce((acc, t) => {
    const k = wk(t.date);
    acc[k] = (acc[k] || 0) + tPnL(t);
    return acc;
  }, {});
  const byMonth = journalTrades.reduce((acc, t) => {
    const k = mk(t.date);
    acc[k] = (acc[k] || 0) + tPnL(t);
    return acc;
  }, {});
  const tByDay = journalTrades.reduce((acc, t) => {
    if (!acc[t.date]) acc[t.date] = [];
    acc[t.date].push(t);
    return acc;
  }, {});

  const tagStats = tags
    .map((tag) => {
      const tg = journalTrades.filter((t) => (t.tags || []).includes(tag.name)),
        tw = tg.filter((t) => tPnL(t) > 0).length;
      return { ...tag, count: tg.length, wr: tg.length ? Math.round((tw / tg.length) * 100) : 0, pnl: tg.reduce((s, t) => s + tPnL(t), 0) };
    })
    .sort((a, b) => b.count - a.count);

  const mKey = `${calYear}-${String(calMonth + 1).padStart(2, "0")}`;
  const mTrades = journalTrades.filter((t) => t.date.startsWith(mKey));
  const mPnl = mTrades.reduce((s, t2) => s + tPnL(t2), 0);
  const mWins = mTrades.filter((t2) => tPnL(t2) > 0).length;
  const mWr = mTrades.length ? Math.round((mWins / mTrades.length) * 100) : 0;
  const mRRs = mTrades.filter((t2) => t2.rr);
  const mAvgRR = mRRs.length ? (mRRs.reduce((s, t2) => s + (t2.rr || 0), 0) / mRRs.length).toFixed(2) : "—";
  const mGrossW = mTrades.filter((t2) => tPnL(t2) > 0).reduce((s, t2) => s + tPnL(t2), 0);
  const mGrossL = Math.abs(mTrades.filter((t2) => tPnL(t2) < 0).reduce((s, t2) => s + tPnL(t2), 0));
  const mPf = mGrossL > 0 ? (mGrossW / mGrossL).toFixed(2) : "—";
  const now = new Date();
  const todayKey = todayStr();
  const isCurMonth = calYear === now.getFullYear() && calMonth === now.getMonth();

  const calDays = (() => {
    const r = [],
      first = new Date(calYear, calMonth, 1).getDay(),
      dim = new Date(calYear, calMonth + 1, 0).getDate();
    for (let i = 0; i < first; i++) r.push(null);
    for (let d = 1; d <= dim; d++) {
      const k = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      r.push({ key: k, day: d, pnl: byDay[k] ?? null, count: (tByDay[k] || []).length, hasNote: !!dayNotes[k]?.trim() });
    }
    while (r.length % 7 !== 0) r.push(null);
    return r;
  })();

  const openDay = (dateKey) => {
    setDayPopup(dateKey);
    setDayNoteVal(dayNotes[dateKey] || "");
  };
  const closeDay = () => setDayPopup(null);

  if (dbLoading || !form) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--page)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, fontFamily: "'Inter',system-ui,sans-serif" }}>
        <div style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--accent)", boxShadow: "0 0 12px var(--accent)", animation: "pulse 1s infinite" }} />
        <div style={{ fontSize: 11, color: "var(--faint)" }}>Loading your trades...</div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--page)", fontFamily: "'Inter',system-ui,sans-serif", color: "var(--ink-2)" }}>
      {/* TOP BAR */}
      <div className="topbar" style={{ borderBottom: "1px solid var(--surface-3)", padding: "13px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, background: "var(--page)", zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent)", boxShadow: "0 0 8px var(--accent)" }} />
          <span style={{ fontFamily: "'Syne',sans-serif", fontSize: 16, fontWeight: 800, color: "var(--ink)" }}>TradeMethod</span>
          {syncing && <span style={{ fontSize: 9, color: "var(--faint)", animation: "pulse 1s infinite" }}>syncing...</span>}
        </div>
        <div className="topbar-actions" style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {journalTrades.length > 0 && (
            <button onClick={() => exportCSV(journalTrades)} style={{ background: "var(--surface-3)", border: "1px solid var(--border)", borderRadius: 7, color: "var(--ink-muted)", padding: "7px 11px", cursor: "pointer", fontSize: 11, fontFamily: "'Inter',system-ui,sans-serif" }}>
              ↓ CSV
            </button>
          )}
          <button onClick={() => setModal("import")} style={{ background: "var(--surface-3)", border: "1px solid var(--border)", borderRadius: 7, color: "var(--ink-muted)", padding: "7px 11px", cursor: "pointer", fontSize: 11, fontFamily: "'Inter',system-ui,sans-serif" }}>
            ↑ Import
          </button>
          <span style={{ fontSize: 10, color: "var(--faint)", maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.email}</span>
          <ThemeToggle />
          <button onClick={onSignOut} style={{ background: "none", border: "1px solid var(--border)", borderRadius: 7, color: "var(--ink-muted)", padding: "6px 12px", cursor: "pointer", fontSize: 11, fontFamily: "'Inter',system-ui,sans-serif" }}>
            Sign out
          </button>
          <button onClick={() => setBacktestOpen(true)} title="Backtest area" style={{ background: "var(--accent-soft)", border: "1px solid var(--accent-2)", borderRadius: 8, color: "var(--accent-2)", padding: "7px 12px", cursor: "pointer", fontSize: 11, fontFamily: "'Inter',system-ui,sans-serif" }}>
            ⏪ Backtest
          </button>
          <button onClick={() => setInvestOpen(true)} title="Investing / swing portfolio" style={{ background: "var(--good-soft)", border: "1px solid var(--good)", borderRadius: 8, color: "var(--good)", padding: "7px 12px", cursor: "pointer", fontSize: 11, fontFamily: "'Inter',system-ui,sans-serif" }}>
            📈 השקעות
          </button>
          <button onClick={openAdd} style={{ ...BP, padding: "7px 14px", fontSize: 11 }}>
            + Trade
          </button>
        </div>
      </div>

      {/* NAV */}
      <div className="navbar" style={{ display: "flex", gap: 2, padding: "10px 24px 0", borderBottom: "1px solid var(--surface-2)", overflowX: "auto" }}>
        {[
          ["dashboard", "📊 Dashboard"],
          ["accounts", "💼 תיקים"],
          ["calendar", "📅 Calendar"],
          ["trades", "📋 Trades"],
          ["stats", "📈 Analytics"],
          ["coach", "🧠 מאמן AI"],
          ["tags", "🏷️ Setups"],
          ["playbook", "📓 Playbook"],
          ["settings", "⚙️ Settings"],
        ].map(([k, l]) => (
          <button key={k} className={`nt${tab === k ? " on" : ""}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      <div className="wrap" style={{ padding: "22px 24px", maxWidth: 1100, margin: "0 auto" }}>
        {tab === "dashboard" && (
          <AccountStatus
            accounts={accounts}
            activeId={activeAccountId}
            onChangeActive={chooseAccount}
            trades={journalTrades}
            todayKey={todayStr()}
            onManage={() => setTab("accounts")}
          />
        )}

        {tab === "dashboard" && (
          <RuleGuard
            account={accounts.find((a) => a.id === activeAccountId) || null}
            trades={journalTrades}
            todayKey={todayStr()}
            CT={CT}
            onManage={() => setTab("accounts")}
          />
        )}

        {tab === "accounts" && (
          <AccountsTab
            accounts={accounts}
            trades={journalTrades}
            todayKey={todayStr()}
            activeId={activeAccountId}
            onSetActive={chooseAccount}
            onCreate={addAccount}
            onUpdate={editAccount}
            onDelete={removeAccount}
            onAdopt={adoptTrades}
            INST={INST}
            CT={CT}
          />
        )}

        {tab === "dashboard" && (
          <Dashboard
            trades={journalTrades}
            goal={monthlyGoal}
            onSaveGoal={saveGoal}
            mPnl={mPnl}
            mWr={mWr}
            mTrades={mTrades}
            mPf={mPf}
            mAvgRR={mAvgRR}
            calMonth={calMonth}
            tags={tags}
            instrumentMeta={instrumentMeta}
            openEdit={openEdit}
            deleteTrade={deleteTrade}
          />
        )}

        {tab === "calendar" && (
          <Calendar
            calYear={calYear}
            calMonth={calMonth}
            navMonth={navMonth}
            goToday={() => {
              setCalYear(now.getFullYear());
              setCalMonth(now.getMonth());
            }}
            isCurMonth={isCurMonth}
            calDays={calDays}
            todayKey={todayKey}
            openDay={openDay}
            mPnl={mPnl}
            mTrades={mTrades}
            mWr={mWr}
          />
        )}

        {tab === "trades" && <TradesList trades={journalTrades} tags={tags} instrumentMeta={instrumentMeta} accounts={accounts} openEdit={openEdit} deleteTrade={deleteTrade} />}

        {tab === "stats" && <Analytics trades={journalTrades} totalAll={totalAll} winRate={winRate} grossW={grossW} grossL={grossL} byDay={byDay} byWeek={byWeek} byMonth={byMonth} setCalYear={setCalYear} setCalMonth={setCalMonth} setTab={setTab} />}

        {tab === "tags" && <Setups tagStats={tagStats} setModal={setModal} deleteTag={deleteTag} />}

        {tab === "playbook" && <Playbook userId={user.id} />}

        {tab === "coach" && <Coach trades={journalTrades} accounts={accounts} CT={CT} todayKey={todayStr()} />}

        {tab === "settings" && <Settings trades={journalTrades} user={user} setTrades={setTrades} sb={sb} CT={CT} INST={INST} instrumentMeta={instrumentMeta} userId={user.id} accounts={accounts} onInstrumentsChanged={(ct, inst, meta) => { setCT(ct); setINST(inst); setInstrumentMeta(meta); }} />}
      </div>

      {dayPopup && (
        <DayPopup dateKey={dayPopup} trades={journalTrades} tags={tags} instrumentMeta={instrumentMeta} userId={user.id} dayNoteVal={dayNoteVal} setDayNoteVal={setDayNoteVal} onClose={closeDay} onSaveNote={saveDayNote} onDelete={deleteTrade} onEdit={openEdit} />
      )}

      {backtestOpen && (
        <BacktestArea
          userId={user.id}
          trades={trades}
          tags={tags}
          instrumentMeta={instrumentMeta}
          dayNotes={dayNotes}
          onSaveNote={saveDayNote}
          onNewTrade={openFolderTrade}
          onEditTrade={openEdit}
          onDeleteTrade={deleteTrade}
          onClose={() => setBacktestOpen(false)}
        />
      )}

      {investOpen && <InvestingArea userId={user.id} onClose={() => setInvestOpen(false)} />}

      {modal === "add" && (
        <TradeModal
          form={form}
          set={set}
          step={step}
          setStep={setStep}
          editId={editId}
          closing={closing}
          addExit={addExit}
          updateExit={updateExit}
          removeExit={removeExit}
          contractsOk={contractsOk}
          usedContracts={usedContracts}
          toggleEvent={toggleEvent}
          toggleTag={toggleTag}
          toggleMistake={toggleMistake}
          tags={tags}
          CT={CT}
          INST={INST}
          totalPnL_form={totalPnL_form}
          accounts={accounts}
          journalTrades={journalTrades}
          saveError={saveError}
          onClose={closeModal}
          onSave={saveTrade}
        />
      )}

      {modal === "tag" && <TagModal newTag={newTag} setNewTag={setNewTag} onCreate={addTag} onClose={() => setModal(null)} />}

      {modal === "import" && <ImportModal CT={CT} existingTrades={journalTrades} onImport={importTrades} onClose={() => setModal(null)} />}
    </div>
  );
}
