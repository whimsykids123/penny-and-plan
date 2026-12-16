"use client";
import { useCallback, useEffect, useState } from "react";
import { api, Icon, monthLabel, shiftYm, todayYm, budgetYm, monthRange, Toast, navPush } from "./ui";
import { TABS, tabLabel, isHidden } from "@/lib/prefs";
import { THEMES } from "@/lib/themes";
import Auth from "./Auth";
import Onboarding from "./Onboarding";
import Budget from "./Budget";
import Activity, { TxSheet } from "./Activity";
import Plans from "./Plans";
import Reports from "./Reports";
import Settings from "./Settings";
import Chat from "./Chat";
import AddSheet from "./AddSheet";
import SimilarSheet from "./Similar";
import QuickCat from "./QuickCat";
import DupesSheet from "./Dupes";
import ImportSheet from "./Import";
import RequestSheet from "./Request";

function applyTheme(key) {
  const t = THEMES[key] || THEMES.coral;
  const r = document.documentElement.style;
  r.setProperty("--bg", t.bg); r.setProperty("--surface", t.surface); r.setProperty("--ink", t.ink);
  r.setProperty("--muted", t.muted); r.setProperty("--line", t.line); r.setProperty("--primary", t.primary);
  r.setProperty("--primary-soft", t.primarySoft); r.setProperty("--accent", t.accent);
  r.setProperty("--good", t.good); r.setProperty("--bad", t.bad);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.bg);
  return t;
}

export default function App() {
  const [me, setMe] = useState(undefined);
  const [themeKey, setThemeKey] = useState("coral");
  const [ym, setYm] = useState(todayYm());
  const [tab, setTab] = useState("budget");
  const [actFilter, setActFilter] = useState("all");
  const [planTab, setPlanTab] = useState("goals");
  const [data, setData] = useState(null);
  const [cats, setCats] = useState([]);
  const [version, setVersion] = useState(0);
  const [similar, setSimilar] = useState(null); // { items, category_id } after a category change
  useEffect(() => { const h = (e) => setSimilar(e.detail); window.addEventListener("pp:similar", h); return () => window.removeEventListener("pp:similar", h); }, []);
  const [chat, setChat] = useState(false);
  const [add, setAdd] = useState(null); // null | "menu" | "manual" | "photo" | "bank" | "history"
  const [tx, setTx] = useState(null);
  const [txFull, setTxFull] = useState(null);
  const [dupes, setDupes] = useState(false);
  const [importing, setImporting] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => { const h = () => setImporting(true); window.addEventListener("pp:import", h); return () => window.removeEventListener("pp:import", h); }, []);
  useEffect(() => { const h = () => setDupes(true); window.addEventListener("pp:dupes", h); return () => window.removeEventListener("pp:dupes", h); }, []);
  const [toastText, setToastText] = useState("");

  const toast = useCallback((t) => { setToastText(t); clearTimeout(window.__pt); window.__pt = setTimeout(() => setToastText(""), 2800); }, []);
  const loadMe = useCallback(async () => {
    const r = await api("/api/me").catch(() => ({ user: null }));
    setMe(r);
    if (r.user) {
      setThemeKey(r.user.theme);
      const z = { large: 1.12, xl: 1.25 }[r.user.prefs?.textSize] || 1;
      try { document.body.style.zoom = z; } catch {}
      if (!window.__ppYmSet) { window.__ppYmSet = true; setYm(budgetYm(r.user.month_start || 1)); }
    }
    return r;
  }, []);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => { loadMe(); }, [loadMe]);
  useEffect(() => {
    const h = () => { api("/api/categories").then((r) => setCats(r.items)).catch(() => {}); setVersion((v) => v + 1); };
    window.addEventListener("pp:cats", h);
    return () => window.removeEventListener("pp:cats", h);
  }, []);
  useEffect(() => { applyTheme(themeKey); }, [themeKey]);

  useEffect(() => {
    if (!me?.user?.setup_done) return;
    api(`/api/month?ym=${ym}`).then(setData).catch((e) => toast(e.message));
    api("/api/categories").then((r) => setCats(r.items)).catch(() => {});
  }, [me, ym, version]);

  // auto-sync linked banks when the app opens (at most every 3 hours)
  useEffect(() => {
    if (!me?.user?.setup_done) return;
    api("/api/bank").then(async (r) => {
      if (!r.accounts.length) return;
      const last = Math.min(...r.accounts.map((a) => (a.synced_at ? new Date(a.synced_at).getTime() : 0)));
      if (Date.now() - last > 3 * 3600 * 1000) {
        const s = await api("/api/bank/sync", { body: {} }).catch(() => null);
        if (s?.added) { toast(`${s.added} new transaction${s.added > 1 ? "s" : ""} from your bank`); refresh(); }
      }
    }).catch(() => {});
  }, [me?.user?.id]);

  if (me === undefined) return <div className="auth"><span className="spin" /></div>;
  if (!me.user) return <Auth onDone={loadMe} />;
  if (!me.user.setup_done) return <Onboarding user={me.user} onDone={async (next) => { await loadMe(); if (next) setAdd(next); }} />;

  const theme = THEMES[themeKey] || THEMES.coral;
  const user = me.user;
  const { name, year } = monthLabel(ym);
  const status = data?.ym === ym ? (data.month ? data.month.status : null) : undefined;
  const goTo = (t, sub) => {
    if (t !== tab) { const was = tab, f = actFilter, pt = planTab; navPush(() => { setTab(was); setActFilter(f); setPlanTab(pt); window.scrollTo(0, 0); }); }
    setTab(t); if (t === "activity" && sub) setActFilter(sub); if (t === "plan" && sub) setPlanTab(sub); window.scrollTo(0, 0); };
  const showMonth = tab === "budget" || tab === "activity";
  const prefs = user.prefs || {};
  const start = user.month_start || 1;
  const nowYm = budgetYm(start);
  const visibleTabs = TABS.filter(([k]) => !isHidden(prefs, "hideTabs", k));
  const TITLES = { plan: tabLabel(prefs, "plan"), reports: tabLabel(prefs, "reports"), settings: tabLabel(prefs, "settings") };

  return (
    <div className="app">
      <header className="header">
        <div className="header-top">
          <div className="brand"><span className="brand-dot">P</span>Penny & Plan</div>
          <div className="row" style={{ gap: 8 }}>
            {showMonth && status !== undefined && (
              <span className={"pill " + (status === "open" ? "open" : status === "closed" ? "closed" : "warn")}>
                {status === "open" ? "Open" : status === "closed" ? <><Icon name="lock" size={11} /> Closed</> : "Not started"}
              </span>
            )}
            <button className="help-btn" onClick={() => setHelp(true)} aria-label="Help and requests"><Icon name="chat" size={15} /> Help</button>
            <button className="icon-btn primary" onClick={() => setAdd("menu")} aria-label="Add"><Icon name="plus" size={18} /></button>
          </div>
        </div>
        {showMonth ? (
          <div className="month-row">
            <div className="month-name">{name}<small>{monthRange(ym, start) || year}</small></div>
            <div className="arrows">
              <button className="icon-btn" onClick={() => setYm(shiftYm(ym, -1))} aria-label="Previous month"><Icon name="chevL" /></button>
              {ym !== nowYm && <button className="icon-btn" style={{ width: "auto", padding: "0 10px", fontSize: 12, fontWeight: 700 }} onClick={() => setYm(nowYm)}>Today</button>}
              <button className="icon-btn" onClick={() => setYm(shiftYm(ym, 1))} aria-label="Next month"><Icon name="chevR" /></button>
            </div>
          </div>
        ) : (
          <div className="month-name">{TITLES[tab]}</div>
        )}
      </header>

      {tab === "budget" && <Budget openHistory={() => setAdd("history")} openStatement={() => setAdd("photo")} ym={ym} data={data?.ym === ym ? data : null} user={user} theme={theme} refresh={refresh} toast={toast} goTo={goTo} openTx={setTx} />}
      {tab === "activity" && <Activity ym={ym} filter={actFilter} setFilter={setActFilter} categories={cats} latestOpen={data?.latestOpen} refresh={refresh} openTx={setTx} version={version} toast={toast} showCash={(user.prefs || {}).showCash !== false} />}
      {tab === "plan" && <Plans openTx={setTxFull} prefs={prefs} tab={planTab} setTab={setPlanTab} categories={cats} toast={toast} version={version} refresh={refresh} />}
      {tab === "reports" && <Reports ym={ym} theme={theme} />}
      {tab === "settings" && <Settings user={user} members={me.members} refreshMe={loadMe} setTheme={setThemeKey} toast={toast} openBank={() => setAdd("bank")} bankVersion={version} categories={cats} refresh={refresh} />}

      <button className="fab" onClick={() => setChat(true)} aria-label="Chat"><Icon name="chat" size={24} /></button>

      <nav className="nav">
        <div className="nav-inner">
          {visibleTabs.map(([k]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => goTo(k)}><Icon name={{ budget: "home", activity: "list", plan: "target", reports: "chart", settings: "gear" }[k]} size={22} />{tabLabel(prefs, k)}</button>
          ))}
        </div>
      </nav>

      {chat && <Chat ym={ym} user={user} onClose={() => setChat(false)} onChanged={(th, pc) => { if (th) setThemeKey(th); if (pc) loadMe(); refresh(); }} />}
      {add && <AddSheet ym={ym} categories={cats} initial={add === "menu" ? null : add === "history" ? "photo" : add} history={add === "history"} aiOn={user.has_ai} bankInfo={{ ready: me.bankReady }}
        onClose={() => setAdd(null)} onDone={() => { setAdd(null); refresh(); }} toast={toast} />}
      {tx && <QuickCat tx={tx} categories={cats} onClose={() => setTx(null)} onDone={() => { setTx(null); refresh(); }} onMore={() => { setTxFull(tx); setTx(null); }} toast={toast} />}
      {txFull && <TxSheet tx={txFull} categories={cats} onClose={() => setTxFull(null)} onDone={() => { setTxFull(null); refresh(); }} toast={toast} />}
      {similar && <SimilarSheet items={similar.items} categoryId={similar.category_id} categories={cats} toast={toast} onClose={() => setSimilar(null)} onDone={() => { setSimilar(null); refresh(); }} />}
      {help && <RequestSheet user={user} onClose={() => setHelp(false)} />}
      {importing && <ImportSheet ym={ym} categories={cats} onClose={() => setImporting(false)} onDone={() => { setImporting(false); refresh(); }} toast={toast} />}
      {dupes && <DupesSheet categories={cats} onClose={() => setDupes(false)} onDone={() => { setDupes(false); refresh(); }} toast={toast} />}
      <Toast text={toastText} />
    </div>
  );
}
