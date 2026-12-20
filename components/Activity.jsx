"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { api, money, fmtDate, Icon, Sheet, monthLabel } from "./ui";
import { CatOptions as CatOpts, CatSelect } from "./Categories";
import TxRow from "./TxRow";

export default function Activity({ ym, filter, setFilter, categories, latestOpen, refresh, openTx, version, toast, showCash = true }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState("");
  const [dupeCount, setDupeCount] = useState(0);
  const [newCount, setNewCount] = useState(0); // not reviewed yet (no category, or only our guess)
  useEffect(() => { api(`/api/transactions?ym=${ym}&unreviewed=1`).then((r) => setNewCount(r.items.length)).catch(() => {}); }, [ym, version]);
  const [listBy, setListByState] = useState(() => { try { return localStorage.getItem("pp:listBy") || "line"; } catch { return "line"; } });
  const setListBy = (v) => { setListByState(v); try { localStorage.setItem("pp:listBy", v); } catch {} };
  const [account, setAccount] = useState("");
  const [accounts, setAccounts] = useState([]);
  useEffect(() => { api("/api/accounts").then((r) => setAccounts(r.accounts || [])).catch(() => {}); }, []);
  useEffect(() => { Promise.all([api("/api/dupes").catch(() => ({ pairs: [] })), api("/api/transfers").catch(() => ({ issues: [] }))]).then(([a, b]) => setDupeCount(a.pairs.length + b.issues.length)); }, [version]);

  // only blank the list when switching month/filter/account — after an edit, keep it (and your scroll spot) while it reloads
  const listKey = useRef("");
  useEffect(() => {
    const key = `${ym}|${filter}|${account}`;
    if (listKey.current !== key) { listKey.current = key; setItems(null); }
    const url = filter === "review" ? "/api/transactions?view=review" : `/api/transactions?ym=${ym}${filter === "uncategorized" ? "&unreviewed=1" : filter === "cash" ? "&cash=1" : ""}${account ? `&account=${account}` : ""}`;
    let off = false;
    api(url).then((r) => { if (!off) setItems(r.items); }).catch(() => { if (!off) setItems([]); });
    return () => { off = true; };
  }, [ym, filter, version, account]);

  const isNew = (t) => t.category_id == null || t.cat_auto; // not reviewed by you yet
  const catName = (id) => categories.find((c) => c.id === id)?.name;
  const shown = (items || []).filter((t) => !q || t.description.toLowerCase().includes(q.toLowerCase()));

  async function quickCat(t, cid) {
    try {
      const r = await api(`/api/transactions/${t.id}`, { method: "PATCH", body: { category_id: cid ? Number(cid) : null } });
      if (r.also) toast(`Got it — filed ${r.also} more from the same place too`);
      refresh();
    }
    catch (e) { toast(e.message); }
  }

  return (
    <div className="page">
      <div className="seg">
        <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All</button>
        <button className={filter === "uncategorized" ? "on" : ""} onClick={() => setFilter("uncategorized")}>New{newCount ? ` (${newCount})` : ""}</button>
        {showCash && <button className={filter === "cash" ? "on" : ""} onClick={() => setFilter("cash")}>Cash</button>}
        <button className={filter === "review" ? "on" : ""} onClick={() => setFilter("review")}>Review</button>
      </div>
      {dupeCount > 0 && (
        <button className="banner" style={{ width: "100%", textAlign: "left" }} onClick={() => window.dispatchEvent(new Event("pp:dupes"))}>
          <Icon name="inbox" /><span className="grow"><b>{dupeCount} thing{dupeCount === 1 ? "" : "s"} may be counted twice</b> — duplicates or transfers between your accounts. Tap to review.</span><Icon name="chevR" size={16} />
        </button>
      )}
      {filter !== "review" && (
        <select value={account} onChange={(e) => setAccount(e.target.value)}>
          <option value="">All accounts & cards</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.last4 ? ` ••${a.last4}` : ""}</option>)}
          <option value="photo">Statement uploads (no card picked)</option>
          <option value="manual">Added by hand</option>
          {showCash && <option value="cash">Cash</option>}
        </select>
      )}
      {filter !== "review" && <input placeholder="Search transactions" value={q} onChange={(e) => setQ(e.target.value)} />}
      {filter === "review" && (
        <div className="banner"><Icon name="inbox" /><span className="grow">These came in after their month was closed. Choose which month each belongs to.</span></div>
      )}
      {filter === "all" && items && shown.length > 0 && (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, marginBottom: -4 }}>
          <span className="small muted">List by</span>
          {[["line", "Budget line"], ["date", "Date"]].map(([k, l]) => <button key={k} className="chip" style={{ padding: "4px 10px", ...(listBy === k ? { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" } : {}) }} onClick={() => setListBy(k)}>{l}</button>)}
        </div>
      )}
      {filter === "all" && items && shown.length > 0 && listBy === "line" ? (
        <Grouped items={shown} categories={categories} openTx={openTx} showCash={showCash} />
      ) : (
      <div className="card">
        {!items && <div className="empty"><span className="spin" /></div>}
        {items && shown.length === 0 && <div className="empty">{filter === "review" ? "Nothing to review." : filter === "uncategorized" ? "All caught up — you've reviewed every transaction." : filter === "cash" ? "No cash transactions this month." : "No transactions this month yet."}</div>}
        {filter === "all" && shown.some(isNew) && shown.some((t) => !isNew(t)) && <div className="group-head"><span className="group-title">New — tap to review</span></div>}
        {(filter === "all" ? [...shown.filter(isNew), ...shown.filter((t) => !isNew(t))] : shown).map((t, i, list) => (
          filter === "review" ? (
            <ReviewRow key={t.id} t={t} latestOpen={latestOpen} categories={categories} refresh={refresh} toast={toast} />
          ) : (
            <Fragment key={t.id}>
              {filter === "all" && i > 0 && isNew(list[i - 1]) && !isNew(t) && <div className="group-head" style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}><span className="group-title">Reviewed</span></div>}
              <TxRow t={t} categories={categories} onOpen={openTx} showCash={showCash} />
            </Fragment>
          )
        ))}
      </div>
      )}
    </div>
  );
}

// "All" view: transactions broken out by budget group and budget line
const CashTag = () => <span className="tag" style={{ background: "color-mix(in srgb, var(--good) 14%, transparent)", color: "var(--good)", marginLeft: 6 }}>Paid in cash</span>;

function Grouped({ items, categories, openTx, showCash }) {
  const [closed, setClosed] = useState({});
  const byCat = {};
  for (const t of items) (byCat[t.category_id ?? "none"] = byCat[t.category_id ?? "none"] || []).push(t);
  const groups = [];
  if (byCat.none) groups.push({ grp: "Needs a category", cats: [{ id: "none", name: "Uncategorized", kind: "expense" }] });
  for (const g of [...new Set(categories.map((c) => c.grp))]) {
    const cats = categories.filter((c) => c.grp === g && byCat[c.id]);
    if (cats.length) groups.push({ grp: g, cats });
  }
  return groups.map(({ grp, cats }) => {
    const total = cats.reduce((s, c) => s + byCat[c.id].reduce((x, t) => x + Number(t.amount), 0), 0);
    return (
      <div key={grp} className="card">
        <div className="group-head"><span className="group-title">{grp}</span><span className="small muted num">{money(total, true)}</span></div>
        {cats.map((c) => {
          const txs = byCat[c.id];
          const sum = txs.reduce((x, t) => x + Number(t.amount), 0);
          const isOpen = !closed[c.id];
          return (
            <div key={c.id} style={{ borderTop: "1px solid var(--line)" }}>
              <button className="row" style={{ width: "100%", padding: "10px 0" }} onClick={() => setClosed({ ...closed, [c.id]: isOpen })}>
                <span className="row" style={{ gap: 6 }}><span className={"chev" + (isOpen ? " open" : "")}><Icon name="chevR" size={14} /></span><b style={{ fontWeight: 700 }}>{c.name}</b><span className="small muted">({txs.length})</span></span>
                <b className={"num " + (sum > 0 ? "good" : "")}>{money(sum, true)}</b>
              </button>
              {isOpen && txs.map((t) => <TxRow key={t.id} t={t} categories={categories} onOpen={openTx} showCash={showCash} indent />)}
            </div>
          );
        })}
      </div>
    );
  });
}

export const CatOptions = CatOpts;

function ReviewRow({ t, latestOpen, categories, refresh, toast }) {
  const own = t.ym;
  const [target, setTarget] = useState(latestOpen || own);
  const [cat, setCat] = useState(t.category_id || "");
  const opts = [...new Set([latestOpen, own].filter(Boolean))];
  async function assign() {
    try { await api(`/api/transactions/${t.id}`, { method: "PATCH", body: { assign_ym: target, category_id: cat ? Number(cat) : null } }); refresh(); toast("Moved"); }
    catch (e) { toast(e.message); }
  }
  async function del() {
    if (!confirm("Delete this transaction?")) return;
    await api(`/api/transactions/${t.id}`, { method: "DELETE" }); refresh();
  }
  return (
    <div className="tx" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
      <div className="row">
        <span className="tx-main"><div className="tx-desc">{t.description}</div><div className="tx-meta">{fmtDate(t.date)} · dated in {monthLabel(own).name} (closed)</div></span>
        <span className="tx-amt num">{money(t.amount, true)}</span>
      </div>
      <div className="grid2">
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          {opts.map((o) => <option key={o} value={o}>{monthLabel(o).name} {monthLabel(o).year}{o === own ? " (reopen first)" : ""}</option>)}
        </select>
        <CatSelect value={cat} onChange={setCat} categories={categories} empty="Category…" />
      </div>
      <div className="grid2">
        <button className="btn sm danger" style={{ width: "100%" }} onClick={del}>Delete</button>
        <button className="btn sm" style={{ width: "100%" }} onClick={assign}>Move to {monthLabel(target).name}</button>
      </div>
    </div>
  );
}

export function TxSheet({ tx, categories, onClose, onDone, toast }) {
  const [cat, setCat] = useState(tx.category_id || "");
  const [desc, setDesc] = useState(tx.description);
  const [amount, setAmount] = useState(String(Math.abs(tx.amount)));
  const [dir, setDir] = useState(Number(tx.amount) > 0 ? "in" : "out");
  const [note, setNote] = useState(tx.note || "");
  const [cash, setCash] = useState(tx.source === "cash");
  const [date, setDate] = useState(String(tx.date).slice(0, 10));
  const [err, setErr] = useState("");
  const [guess, setGuess] = useState(null);
  // nothing picked yet? guess first, from past entries
  useEffect(() => {
    if (tx.category_id) return;
    api("/api/guess", { body: { items: [{ description: tx.description, amount: tx.amount }] } })
      .then((r) => { const g = r.guesses[0]; if (g) { setGuess(g); setCat((c) => c || String(g.category_id)); } }).catch(() => {});
  }, []);
  async function save() {
    try {
      const r = await api(`/api/transactions/${tx.id}`, { method: "PATCH", body: { category_id: cat ? Number(cat) : null, description: desc, amount: (dir === "in" ? 1 : -1) * (Number(amount) || 0), note, cash, ...(tx.source !== "bank" ? { date } : {}) } });
      if (r.also && toast) toast(`Got it — filed ${r.also} more from the same place too`);
      onDone();
    } catch (e) { setErr(e.message); }
  }
  async function del() {
    if (!confirm("Delete this transaction?")) return;
    try { await api(`/api/transactions/${tx.id}`, { method: "DELETE" }); onDone(); } catch (e) { setErr(e.message); }
  }
  return (
    <Sheet title="Transaction" onClose={onClose}>
      <div className="stack">
        <div className="small muted">{fmtDate(tx.date)} · {tx.source === "bank" ? `From ${tx.account_name || "bank"}` : tx.source === "photo" ? "From statement photo" : tx.source === "cash" ? "Paid in cash" : tx.source === "import" ? "Imported from a file" : "Added by hand"}</div>
        <div className="field"><label>Description</label><input value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        {tx.source !== "bank" && <div className="field"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>}
        <div className="grid2">
          <div className="field"><label>Amount</label><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></div>
          <div className="field"><label>Type</label><select value={dir} onChange={(e) => setDir(e.target.value)}><option value="out">Money out</option><option value="in">Money in</option></select></div>
        </div>
        <div className="field"><label>Category</label><CatSelect value={cat} onChange={(v) => { setGuess(null); setCat(v); }} categories={categories} empty="Uncategorized" />
          {guess && String(cat) === String(guess.category_id) && <div className="small guess-hint"><Icon name="sparkle" size={14} /> {guess.why === "learned" ? "You picked this last time" : guess.why === "history" ? "Guessed from your past entries" : "Our best guess"} — save to confirm.</div>}
          {tx.cat_auto && !guess && String(cat) === String(tx.category_id) && <div className="small guess-hint"><Icon name="sparkle" size={14} /> We guessed this one. Change it if it's wrong and we'll remember.</div>}
        </div>
        {tx.source !== "bank" && <label className="row" style={{ justifyContent: "flex-start", gap: 10 }}><input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} style={{ width: 20, height: 20 }} /> Paid / received in cash</label>}
        <div className="field"><label>Note</label><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to remember about this" /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save}>Save</button>
        <button className="btn danger" onClick={del}><Icon name="trash" size={18} /> Delete</button>
      </div>
    </Sheet>
  );
}
