"use client";
import { useEffect, useState } from "react";
import { api, money, Icon, fmtDate } from "./ui";
import { THEMES } from "@/lib/themes";
import { CategoryEditor, GroupEditor, MainCategoryEditor, catsChanged } from "./Categories";
import OrphanSheet from "./Orphans";
import { useDrag, applyLineDrop, saveLineDrop, applyGroupDrop } from "./Drag";
import Customize from "./Customize";
import RequestSheet from "./Request";

export default function Settings({ user, members, refreshMe, setTheme, toast, openBank, bankVersion, categories, refresh }) {
  const [accounts, setAccounts] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [aiKey, setAiKey] = useState("");
  const [newCat, setNewCat] = useState({ name: "", grp: "", kind: "expense" });
  const [catEdit, setCatEdit] = useState(null);
  const [localCats, setLocalCats] = useState(null); // just-dragged order
  useEffect(() => { setLocalCats(null); }, [categories]);
  const dnd = useDrag(async (d) => {
    const cats = localCats || categories;
    try {
      if (d.kind === "line") { const r = applyLineDrop(cats, d); if (!r) return; setLocalCats(r.list); await saveLineDrop(api, d.id, r, d.grp); }
      else { const order = applyGroupDrop([...new Set(cats.map((c) => c.grp))], d); setLocalCats(order.flatMap((g) => cats.filter((c) => c.grp === g))); await api("/api/categories", { method: "PATCH", body: { groupOrder: order } }); }
      catsChanged(); refresh();
    } catch (e) { toast(e.message); }
  });
  const [groupEdit, setGroupEdit] = useState(null);
  const [mainAdd, setMainAdd] = useState(false);
  const [request, setRequest] = useState(false);

  const [busyAcc, setBusyAcc] = useState(null);
  const [orphans, setOrphans] = useState(null); // { items, account } transfers that may need to count now
  async function toggleAccount(a) {
    const off = !a.excluded;
    if (off && !confirm(`Stop bringing in ${a.name}${a.last4 ? ` ••${a.last4}` : ""}?\n\nIts transactions will be removed from every month that isn't closed.`)) return;
    setBusyAcc(a.id);
    try {
      const r = await api("/api/bank", { method: "PATCH", body: { id: a.id, include: off ? false : true } });
      toast(off ? `${a.name} turned off · ${r.removed} transactions removed` : `${a.name} turned on · ${r.added} transactions brought in`);
      if (off && r.orphans?.length) setOrphans({ items: r.orphans, account: a.name });
      loadBank(); refresh();
    } catch (e) { toast(e.message); }
    setBusyAcc(null);
  }
  const loadBank = () => api("/api/bank").then((r) => setAccounts(r.accounts)).catch(() => setAccounts([]));
  useEffect(() => { loadBank(); }, [bankVersion]);

  async function save(body, msg) {
    try { await api("/api/settings", { method: "PATCH", body }); await refreshMe(); if (msg) toast(msg); } catch (e) { toast(e.message); }
  }
  async function sync() {
    setSyncing(true);
    try { const r = await api("/api/bank/sync", { body: {} }); toast(r.errors?.length ? r.errors[0] : `Synced. ${r.added} new.`); loadBank(); refresh(); }
    catch (e) { toast(e.message); }
    setSyncing(false);
  }
  async function addCat() {
    if (!newCat.name.trim()) return;
    try { await api("/api/categories", { body: newCat }); setNewCat({ name: "", grp: "", kind: "expense" }); refresh(); toast("Category added"); } catch (e) { toast(e.message); }
  }
  async function renameCat(c) {
    const n = prompt("Rename category", c.name);
    if (n && n.trim()) { await api("/api/categories", { method: "PATCH", body: { id: c.id, name: n.trim() } }); refresh(); }
  }
  async function removeCat(c) {
    if (confirm(`Remove ${c.name}? Past transactions are kept.`)) { await api("/api/categories", { method: "PATCH", body: { id: c.id, archived: true } }); refresh(); }
  }
  const cats = localCats || categories;
  const groups = [...new Set(cats.map((c) => c.grp))];
  const links = accounts ? [...new Map(accounts.map((a) => [a.link_id, a.institution])).entries()] : [];

  return (
    <div className="page">
      <button className="option support" onClick={() => setRequest(true)}>
        <span className="oi"><Icon name="chat" /></span>
        <span><b>Help & requests</b><span className="small muted">Ask for a feature, report a problem, or ask a question.</span></span>
      </button>
      <button className="option" onClick={() => window.dispatchEvent(new Event("pp:dupes"))}>
        <span className="oi"><Icon name="inbox" /></span>
        <span><b>Counted twice?</b><span className="small muted">Find duplicates and transfers between your accounts (card payments) so money counts once.</span></span>
      </button>
      <button className="option" onClick={() => window.dispatchEvent(new Event("pp:import"))}>
        <span className="oi"><Icon name="inbox" /></span>
        <span><b>Bring in a past budget</b><span className="small muted">From EveryDollar, YNAB or a spreadsheet — upload the file or link a Google Sheet.</span></span>
      </button>
      {request && <RequestSheet user={user} onClose={() => setRequest(false)} />}
      <div className="card">
        <h3>Color theme</h3>
        <div className="swatches">
          {Object.entries(THEMES).map(([k, t]) => (
            <button key={k} className={"swatch" + (user.theme === k ? " on" : "")} onClick={() => { setTheme(k); save({ theme: k }); }}>
              <span className="dots">{[t.bg, t.primary, t.accent].map((c, i) => <span key={i} style={{ background: c, borderColor: t.surface }} />)}</span>
              <span className="small" style={{ fontWeight: 700 }}>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <Customize user={user} refreshMe={refreshMe} toast={toast} />
      <div className="card stack">
        <h3>Budget style</h3>
        <div className="seg">
          <button className={user.budget_style === "zero" ? "on" : ""} onClick={() => save({ budget_style: "zero" }, "Every dollar gets a job")}>Every dollar</button>
          <button className={user.budget_style === "limits" ? "on" : ""} onClick={() => save({ budget_style: "limits" }, "Spending limits")}>Limits</button>
        </div>
      </div>

      <div className="card stack">
        <h3>Linked banks & cards</h3>
        {accounts === null && <span className="spin" />}
        {accounts?.length === 0 && <div className="small muted">No banks linked yet.</div>}
        {accounts?.length > 0 && <div className="small muted">Turn off an account to stop bringing it in. Its transactions are removed from every month that isn't closed.</div>}
        {accounts?.map((a) => (
          <div key={a.id} className="row" style={{ gap: 10, opacity: a.excluded ? 0.55 : 1 }}>
            <span style={{ flex: 1, minWidth: 0 }}><b>{a.name}</b>{a.last4 ? ` ••${a.last4}` : ""}<div className="small muted">{a.institution}{a.excluded ? " · not brought in" : a.synced_at ? ` · synced ${fmtDate(a.synced_at)}` : ""}{a.balance != null ? ` · ${money(a.balance, true)}` : ""}</div></span>
            <button className={"toggle" + (a.excluded ? "" : " on")} role="switch" aria-checked={!a.excluded} aria-label={`Bring in ${a.name}`} disabled={busyAcc === a.id} onClick={() => toggleAccount(a)}>
              {busyAcc === a.id ? <span className="spin" /> : <span className="knob" />}
            </button>
          </div>
        ))}
        <div className="grid2">
          <button className="btn sm secondary" style={{ width: "100%" }} onClick={openBank}><Icon name="plus" size={16} /> Link</button>
          <button className="btn sm ghost" style={{ width: "100%" }} onClick={sync} disabled={syncing || !accounts?.length}>{syncing ? <span className="spin" /> : <><Icon name="sync" size={16} /> Sync now</>}</button>
        </div>
        {links.map(([id, inst]) => (
          <button key={id} className="small link" style={{ textAlign: "left" }} onClick={async () => {
            if (!confirm(`Disconnect ${inst}?`)) return;
            const rm = confirm(`Also remove ${inst}'s transactions from every month that isn't closed?\n\nOK = remove them · Cancel = keep them`);
            const r = await api(`/api/bank/${id}${rm ? "?removeTx=1" : ""}`, { method: "DELETE" }).catch((e) => toast(e.message));
            loadBank(); refresh(); if (r) toast(rm ? `Disconnected · ${r.removed} transactions removed` : "Disconnected");
            if (rm && r?.orphans?.length) setOrphans({ items: r.orphans, account: inst });
          }}>Disconnect {inst}</button>
        ))}
      </div>

      <div className="card stack">
        <h3>Categories</h3>
        {groups.map((g) => (
          <div key={g} className={dnd.grpCls(g)} data-grp={g} {...(cats.find((c) => c.grp === g)?.kind === "expense" ? { "data-movable": "" } : {})}>
            <div className="row" style={{ margin: "6px 0" }}><span className="row" style={{ gap: 2 }}>{cats.find((c) => c.grp === g)?.kind === "expense" && <span {...dnd.handle("group", g, g)}>≡</span>}<span className="small muted" style={{ fontWeight: 700 }}>{g}</span></span><span className="row" style={{ gap: 12 }}><button className="small link" onClick={() => setCatEdit({ group: g })}>＋ Add</button><button className="small link" onClick={() => setGroupEdit(g)}>Rename</button></span></div>
            {cats.filter((c) => c.grp === g).map((c) => (
              <div key={c.id} className={"row" + dnd.lineCls(c.id, g)} data-line-id={c.id} data-line-grp={g} style={{ padding: "6px 0", gap: 8 }}>
                <span className="row" style={{ gap: 4, justifyContent: "flex-start", flex: 1 }}>{c.kind !== "transfer" && <span {...dnd.handle("line", c.id, c.name)}>≡</span>}<span>{c.name}</span></span>
                <span className="row" style={{ gap: 12 }}><button className="small link" onClick={() => setCatEdit({ cat: c })}>Edit</button><button className="small link" style={{ color: "var(--bad)" }} onClick={() => removeCat(c)}>Remove</button></span>
              </div>
            ))}
          </div>
        ))}
        <div className="grid2">
          <input placeholder="New category" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} />
          <input placeholder="Group" list="grp-opts" value={newCat.grp} onChange={(e) => setNewCat({ ...newCat, grp: e.target.value, kind: e.target.value.toLowerCase() === "income" ? "income" : "expense" })} />
          <datalist id="grp-opts">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        </div>
        <button className="btn sm secondary" style={{ width: "100%" }} onClick={addCat}><Icon name="plus" size={16} /> Add category</button>
        <button className="btn sm ghost" style={{ width: "100%" }} onClick={() => setMainAdd(true)}><Icon name="plus" size={16} /> Add main category</button>
        {dnd.ghost}
        {orphans && <OrphanSheet items={orphans.items} account={orphans.account} categories={categories} toast={toast} onClose={() => setOrphans(null)} onDone={() => { setOrphans(null); refresh(); }} />}
        {catEdit && <CategoryEditor cat={catEdit.cat} defaultGroup={catEdit.group} categories={categories} onClose={() => setCatEdit(null)} onSaved={() => { setCatEdit(null); refresh(); toast("Saved"); }} />}
        {groupEdit && <GroupEditor group={groupEdit} onClose={() => setGroupEdit(null)} onSaved={() => { setGroupEdit(null); refresh(); toast("Main category renamed"); }} />}
        {mainAdd && <MainCategoryEditor onClose={() => setMainAdd(false)} onSaved={() => { setMainAdd(false); refresh(); toast("Main category added"); }} />}
      </div>

      <div className="card stack">
        <h3>Household</h3>
        <div className="row"><span>{user.household_name}</span></div>
        <div className="banner"><span className="grow">Invite code: <b style={{ letterSpacing: ".1em" }}>{user.invite_code}</b><div className="small" style={{ fontWeight: 500 }}>Share this so others can join your budget when they create an account.</div></span></div>
        {members.map((m) => <div key={m.email} className="small">{m.name} <span className="muted">· {m.email}</span></div>)}
      </div>

      <div className="card stack">
        <h3>Smarter chat (optional)</h3>
        <p className="small muted" style={{ margin: 0 }}>The chat works free with simple commands. To let it understand anything you type, add your own Anthropic API key (from console.anthropic.com). You pay Anthropic directly for what you use, usually pennies.</p>
        {user.has_ai ? (
          <div className="row"><span className="pill open"><Icon name="check" size={12} /> AI key added</span><button className="small link" onClick={() => save({ ai_key: null }, "AI key removed")}>Remove</button></div>
        ) : (
          <>
            <input type="password" placeholder="sk-ant-…" value={aiKey} onChange={(e) => setAiKey(e.target.value)} />
            <button className="btn sm secondary" style={{ width: "100%" }} disabled={!aiKey} onClick={() => { save({ ai_key: aiKey }, "AI key saved"); setAiKey(""); }}>Save key</button>
          </>
        )}
      </div>

      <div className="card stack">
        <h3>Account</h3>
        <div className="small">{user.name} · {user.email}</div>
        <button className="btn ghost" onClick={async () => { await api("/api/auth/logout", { body: {} }); location.reload(); }}>Sign out</button>
      </div>
      <p className="small muted" style={{ textAlign: "center" }}>Tip: on iPhone tap Share → Add to Home Screen. On Android tap ⋮ → Add to Home screen.</p>
    </div>
  );
}
