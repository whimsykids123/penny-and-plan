"use client";
import { useEffect, useState } from "react";
import { api, money, fmtDate, Icon, Sheet, todayIso } from "./ui";
import { CatSelect } from "./Categories";

export default function Plans({ openTx, prefs, tab, setTab, categories, toast, version, refresh }) {
  const parts = ["goals", "bills", "debts", "cash"].filter((t) => !(prefs?.hidePlan || []).includes(t));
  if (parts.length && !parts.includes(tab)) setTimeout(() => setTab(parts[0]), 0);
  return (
    <div className="page">
      <div className="seg">
        {parts.length === 0 && <span className="small muted" style={{ padding: 8 }}>All Plan sections are hidden. Turn them on in Settings → Customize.</span>}
        {parts.map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>
      {tab === "goals" && <Goals toast={toast} categories={categories} version={version} />}
      {tab === "bills" && <Bills toast={toast} />}
      {tab === "debts" && <Debts toast={toast} />}
      {tab === "cash" && <Cash categories={categories} toast={toast} version={version} refresh={refresh} openTx={openTx} />}
    </div>
  );
}

function useList(kind) {
  const [items, setItems] = useState(null);
  const load = () => api(`/api/items/${kind}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  useEffect(() => { load(); }, [kind]);
  return [items, load];
}

// A picture for each goal, picked from its name
const GOAL_PICS = [
  [/house|home|apartment|condo|down ?payment|mortgage|dira/i, "🏡", "#e8f3ec"],
  [/car|auto|vehicle|van|minivan/i, "🚗", "#e7f0fb"],
  [/vacation|trip|travel|holiday|israel|flight|getaway/i, "🏖️", "#fdf3e1"],
  [/emergency|rainy|safety|cushion/i, "🛟", "#fde9e7"],
  [/wedding|chasuna|engage|ring/i, "💍", "#f6ecfb"],
  [/bar mitzvah|bas mitzvah|bat mitzvah|simcha|party|celebrat/i, "🎉", "#fdf0f6"],
  [/baby|birth|nursery/i, "🍼", "#eef6fd"],
  [/school|tuition|college|education|camp|yeshiva/i, "🎓", "#eef0fb"],
  [/retire/i, "🌅", "#fdf1e6"],
  [/phone|computer|laptop|tech|tablet/i, "💻", "#eef2f6"],
  [/furniture|couch|kitchen|renovat|remodel/i, "🛋️", "#f3efe9"],
  [/gift|present|chanukah|hanukkah|christmas/i, "🎁", "#fdecec"],
  [/pet|dog|cat/i, "🐶", "#f7f0e6"],
  [/invest|stock|fidelity|retire/i, "📈", "#e8f3ec"],
];
const goalPic = (name) => GOAL_PICS.find(([re]) => re.test(name || "")) || [null, "⭐", "#f3f1fb"];
const GOAL_IDEAS = [["House", "🏡"], ["Car", "🚗"], ["Vacation", "🏖️"], ["Emergency fund", "🛟"], ["Wedding", "💍"], ["Simcha", "🎉"], ["Baby", "🍼"], ["Tuition", "🎓"], ["Furniture", "🛋️"], ["Gifts", "🎁"], ["Tech", "💻"], ["Something else", "⭐"]];

function Goals({ toast, categories = [], version }) {
  const [items, load] = useList("goals");
  useEffect(() => { load(); }, [version]);
  const [adding, setAdding] = useState(false);
  const [contrib, setContrib] = useState(null);
  const [linking, setLinking] = useState(null);
  const [editing, setEditing] = useState(null);
  const lines = categories.filter((c) => c.kind !== "income");
  return (
    <>
      {items && items.length === 0 && <div className="card empty">Save toward something — a vacation, a new car, an emergency fund.</div>}
      {items?.map((g) => {
        const total = Number(g.saved) + Number(g.linked || 0);
        const pct = Number(g.target) > 0 ? Math.min(100, Math.max(0, (total / Number(g.target)) * 100)) : 0;
        return (
          <div key={g.id} className="card">
            <div className="row" style={{ gap: 12, marginBottom: 8 }}>
              <span style={{ width: 52, height: 52, borderRadius: 16, background: goalPic(g.name)[2], display: "grid", placeItems: "center", fontSize: 30, flex: "none" }}>{pct >= 100 ? "🎉" : goalPic(g.name)[1]}</span>
              <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 17 }}>{g.name}</b><div className="small muted">{pct >= 100 ? "You did it!" : `${money(Math.max(0, Number(g.target) - total))} to go`}</div></span>
              <b className="num" style={{ fontSize: 18, color: "var(--good)" }}>{Math.round(pct)}%</b>
            </div>
            <div className="bar" style={{ height: 10 }}><div style={{ width: pct + "%", background: "var(--good)" }} /></div>
            <div className="cat-sub num"><span>{money(total)} saved</span><span>Goal {money(g.target)}{g.due ? ` by ${fmtDate(g.due)}` : ""}</span></div>
            <button className="small link" style={{ textAlign: "left", marginTop: 8 }} onClick={() => setLinking(g)}>
              {g.category_id ? <>Adds automatically from <b>{g.category_name}</b>{Number(g.linked) ? ` · ${money(Number(g.linked))} so far` : ""} · change</> : "＋ Add automatically from a budget line"}
            </button>
            <div className="grid2" style={{ marginTop: 12 }}>
              <button className="btn sm secondary" style={{ width: "100%" }} onClick={() => setContrib(g)}>Add money</button>
              <button className="btn sm ghost" style={{ width: "100%" }} onClick={() => setEditing(g)}>Edit</button>
            </div>
          </div>
        );
      })}
      <button className="btn secondary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> New goal</button>
      {adding && <GoalForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); toast("Goal added"); }} />}
      {editing && <EditGoal goal={editing} onClose={() => setEditing(null)} onDone={(msg) => { setEditing(null); load(); toast(msg); }} />}
      {linking && <LinkGoal goal={linking} lines={lines} onClose={() => setLinking(null)} onSave={async (cid) => {
        // keep what's counted so far when switching or unlinking, so the total doesn't drop
        await api("/api/items/goals", { method: "PATCH", body: { id: linking.id, saved: Number(linking.saved) + Number(linking.linked || 0), category_id: cid ? Number(cid) : "" } });
        setLinking(null); load(); toast(cid ? "Linked — transactions on that line now add to this goal" : "Unlinked");
      }} />}
      {contrib && <AmountSheet title={`Add to ${contrib.name}`} onClose={() => setContrib(null)} onSave={async (v) => {
        await api("/api/items/goals", { method: "PATCH", body: { id: contrib.id, saved: Number(contrib.saved) + v } });
        setContrib(null); load(); toast("Saved!");
      }} />}
    </>
  );
}

function Bills({ toast }) {
  const [items, load] = useList("bills");
  const [adding, setAdding] = useState(false);
  const today = new Date().getDate();
  const total = (items || []).reduce((s, b) => s + Number(b.amount), 0);
  return (
    <>
      <div className="card"><div className="small muted">Monthly bills</div><div className="big num">{money(total)}</div></div>
      <div className="card">
        {items && items.length === 0 && <div className="empty">Add your recurring bills to see what's coming up on your budget screen.</div>}
        {items?.map((b) => {
          const days = b.due_day - today;
          return (
            <div key={b.id} className="tx">
              <span className="tx-icon">{b.due_day}</span>
              <span className="tx-main"><div className="tx-desc">{b.name}</div>
                <div className="tx-meta">{days === 0 ? "Due today" : days > 0 ? `Due in ${days} day${days > 1 ? "s" : ""}` : "Paid / passed this month"}{b.autopay ? " · Autopay" : ""}</div></span>
              <span className="tx-amt num">{money(b.amount)}</span>
              <button className="icon-btn" aria-label="Delete" onClick={async () => { if (confirm(`Delete ${b.name}?`)) { await api(`/api/items/bills?id=${b.id}`, { method: "DELETE" }); load(); } }}><Icon name="trash" size={16} /></button>
            </div>
          );
        })}
      </div>
      <button className="btn secondary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> New bill</button>
      {adding && <ItemForm title="New bill" kind="bills" fields={[["name", "Bill name", "text"], ["amount", "Amount", "money"], ["due_day", "Due day of month (1–31)", "day"], ["autopay", "On autopay", "check"]]}
        onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); toast("Bill added"); }} />}
    </>
  );
}

function payoffMonths(balance, rate, payment) {
  balance = Number(balance); payment = Number(payment); const r = Number(rate) / 100 / 12;
  if (balance <= 0) return 0;
  if (payment <= balance * r || payment <= 0) return null;
  if (r === 0) return Math.ceil(balance / payment);
  return Math.ceil(-Math.log(1 - (r * balance) / payment) / Math.log(1 + r));
}

function Debts({ toast }) {
  const [items, load] = useList("debts");
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(null);
  const total = (items || []).reduce((s, d) => s + Number(d.balance), 0);
  // snowball order: smallest balance first
  const sorted = [...(items || [])].sort((a, b) => Number(a.balance) - Number(b.balance));
  return (
    <>
      <div className="card"><div className="small muted">Total debt</div><div className="big num">{money(total)}</div>
        {sorted.length > 1 && <div className="small muted">Snowball tip: pay extra on <b>{sorted.find((d) => Number(d.balance) > 0)?.name}</b> first (smallest balance).</div>}</div>
      {items && items.length === 0 && <div className="card empty">Track loans and credit cards and watch them shrink.</div>}
      {sorted.map((d) => {
        const start = Number(d.start_balance) || Number(d.balance);
        const pct = start > 0 ? Math.min(100, ((start - Number(d.balance)) / start) * 100) : 100;
        const mo = payoffMonths(d.balance, d.rate, d.min_payment);
        const when = mo != null ? new Date(new Date().getFullYear(), new Date().getMonth() + mo, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : null;
        return (
          <div key={d.id} className="card">
            <div className="row"><b style={{ fontSize: 17 }}>{d.name}</b><b className="num">{money(d.balance)}</b></div>
            <div className="bar" style={{ height: 10 }}><div style={{ width: pct + "%", background: "var(--good)" }} /></div>
            <div className="cat-sub num"><span>{Math.round(pct)}% paid off</span><span>{Number(d.rate)}% APR · {money(d.min_payment)}/mo</span></div>
            <div className="small muted" style={{ marginTop: 6 }}>{Number(d.balance) <= 0 ? "Paid off! 🎉" : when ? `Paid off around ${when} at the minimum payment` : "Minimum payment doesn't cover interest — pay more to make progress."}</div>
            <div className="grid2" style={{ marginTop: 12 }}>
              <button className="btn sm secondary" style={{ width: "100%" }} onClick={() => setPaying(d)}>Log payment</button>
              <button className="btn sm ghost" style={{ width: "100%" }} onClick={async () => { if (confirm(`Delete ${d.name}?`)) { await api(`/api/items/debts?id=${d.id}`, { method: "DELETE" }); load(); } }}>Delete</button>
            </div>
          </div>
        );
      })}
      <button className="btn secondary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> New debt</button>
      {adding && <ItemForm title="New debt" kind="debts" fields={[["name", "Name (e.g. Visa, Car loan)", "text"], ["balance", "Current balance", "money"], ["rate", "Interest rate (APR %)", "money"], ["min_payment", "Minimum monthly payment", "money"]]}
        onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); toast("Debt added"); }} />}
      {paying && <AmountSheet title={`Payment to ${paying.name}`} onClose={() => setPaying(null)} onSave={async (v) => {
        await api("/api/items/debts", { method: "PATCH", body: { id: paying.id, balance: Math.max(0, Number(paying.balance) - v) } });
        setPaying(null); load(); toast("Payment logged");
      }} />}
    </>
  );
}

function Cash({ categories, toast, version, refresh, openTx }) {
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(null);
  const load = () => api("/api/cash").then(setData);
  useEffect(() => { load(); }, [version]);
  return (
    <>
      <div className="card">
        <div className="small muted">Cash on hand</div>
        <div className={"big num " + ((data?.balance || 0) < 0 ? "bad" : "")}>{money(data?.balance || 0, true)}</div>
        <div className="grid2" style={{ marginTop: 12 }}>
          <button className="btn sm secondary" style={{ width: "100%" }} onClick={() => setAdding("in")}>+ Cash in</button>
          <button className="btn sm secondary" style={{ width: "100%" }} onClick={() => setAdding("out")}>− Cash out</button>
        </div>
      </div>
      <div className="card">
        <h3>Cash activity</h3>
        {data?.items.length > 0 && <div className="small muted" style={{ marginTop: -4 }}>Tap any line to edit or delete it.</div>}
        {data?.items.length === 0 && <div className="empty">Log cash you take out or spend so nothing slips through.</div>}
        {data?.items.map((t) => (
          <button key={t.id} className="tx" style={{ width: "100%", textAlign: "left" }} onClick={() => openTx?.(t)}>
            <span className="tx-main"><div className="tx-desc">{t.description}</div><div className="tx-meta">{fmtDate(t.date)}{t.category_name ? ` · ${t.category_name}` : ""}</div></span>
            <span className={"tx-amt num " + (t.amount > 0 ? "good" : "")}>{money(t.amount, true)}</span>
            <Icon name="chevR" size={16} />
          </button>
        ))}
      </div>
      {adding && <CashForm dir={adding} categories={categories} onClose={() => setAdding(null)} onDone={(msg) => { setAdding(null); load(); refresh(); toast(msg); }} />}
    </>
  );
}

function CashForm({ dir, categories, onClose, onDone }) {
  const [f, setF] = useState({ description: dir === "in" ? "ATM withdrawal" : "", amount: "", category_id: "", date: todayIso() });
  const [err, setErr] = useState("");
  async function save() {
    try {
      const r = await api("/api/transactions", { body: { date: f.date, description: f.description || "Cash", amount: (dir === "in" ? 1 : -1) * Number(f.amount), category_id: f.category_id || undefined, source: "cash" } });
      onDone(r.review ? "Saved — waiting in Review (month closed)" : "Saved");
    } catch (e) { setErr(e.message); }
  }
  return (
    <Sheet title={dir === "in" ? "Cash in" : "Cash spent"} onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Description</label><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div className="grid2">
          <div className="field"><label>Amount</label><input inputMode="decimal" autoFocus value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") })} /></div>
          <div className="field"><label>Date</label><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
        </div>
        {dir === "out" && <div className="field"><label>Category</label><CatSelect value={f.category_id} onChange={(v) => setF({ ...f, category_id: v })} categories={categories} empty="Choose…" /></div>}
        {dir === "in" && <p className="small muted" style={{ margin: 0 }}>Cash taken from your bank (ATM) isn't new income — leave the category empty, or pick an income category if this is money you earned.</p>}
        {dir === "in" && <div className="field"><label>Category (optional)</label><CatSelect value={f.category_id} onChange={(v) => setF({ ...f, category_id: v })} categories={categories} filter={(c) => c.kind === "income"} empty="None" /></div>}
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save} disabled={!f.amount}>Save</button>
      </div>
    </Sheet>
  );
}

function ItemForm({ title, kind, fields, onClose, onDone }) {
  const [f, setF] = useState({});
  const [err, setErr] = useState("");
  async function save() {
    try {
      const body = {};
      for (const [k, , t] of fields) {
        if (t === "money") body[k] = f[k] ? Number(f[k]) : 0;
        else if (t === "day") body[k] = Math.min(31, Math.max(1, Number(f[k]) || 1));
        else if (t === "check") body[k] = !!f[k];
        else if (f[k]) body[k] = f[k];
      }
      await api(`/api/items/${kind}`, { body });
      onDone();
    } catch (e) { setErr(e.message); }
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="stack">
        {fields.map(([k, label, t]) => t === "check" ? (
          <label key={k} className="row" style={{ justifyContent: "flex-start", gap: 10 }}><input type="checkbox" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} style={{ width: 20, height: 20 }} /> {label}</label>
        ) : (
          <div key={k} className="field"><label>{label}</label>
            <input type={t === "date" ? "date" : "text"} inputMode={t === "money" ? "decimal" : t === "day" ? "numeric" : undefined}
              value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: t === "money" || t === "day" ? e.target.value.replace(/[^\d.]/g, "") : e.target.value })} />
          </div>
        ))}
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save}>Save</button>
      </div>
    </Sheet>
  );
}

function GoalForm({ onClose, onDone }) {
  const [f, setF] = useState({ name: "" });
  const [pick, setPick] = useState(null);
  const [err, setErr] = useState("");
  async function save() {
    try {
      await api("/api/items/goals", { body: { name: f.name, target: Number(f.target) || 0, saved: Number(f.saved) || 0, ...(f.due ? { due: f.due } : {}) } });
      onDone();
    } catch (e) { setErr(e.message); }
  }
  const money$ = (k) => (e) => setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, "") });
  return (
    <Sheet title="What are you saving for?" onClose={onClose}>
      <div className="stack">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
          {GOAL_IDEAS.map(([n, pic]) => (
            <button key={n} onClick={() => { setPick(n); setF({ ...f, name: n === "Something else" ? "" : n }); }}
              style={{ display: "grid", justifyItems: "center", gap: 4, padding: "10px 4px", borderRadius: 14, border: pick === n ? "2px solid var(--primary)" : "1px solid var(--line)", background: pick === n ? "var(--surface)" : goalPic(n)[2] }}>
              <span style={{ fontSize: 28 }}>{pic}</span><span className="small" style={{ fontWeight: 600, lineHeight: 1.1, textAlign: "center" }}>{n}</span>
            </button>
          ))}
        </div>
        <div className="field"><label>Goal name</label><input value={f.name} placeholder="e.g. Trip to Israel" onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="grid2">
          <div className="field"><label>Target amount</label><input inputMode="decimal" value={f.target || ""} onChange={money$("target")} /></div>
          <div className="field"><label>Already saved</label><input inputMode="decimal" value={f.saved || ""} onChange={money$("saved")} /></div>
        </div>
        <div className="field"><label>Target date (optional)</label><input type="date" value={f.due || ""} onChange={(e) => setF({ ...f, due: e.target.value })} /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save} disabled={!f.name.trim()}>Save goal</button>
      </div>
    </Sheet>
  );
}

function EditGoal({ goal, onClose, onDone }) {
  const linked = Number(goal.linked || 0);
  const [f, setF] = useState({ name: goal.name, target: String(Number(goal.target)), saved: String(Number(goal.saved) + linked), due: goal.due ? String(goal.due).slice(0, 10) : "" });
  const [err, setErr] = useState("");
  const num = (k) => (e) => setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, "") });
  async function save() {
    try {
      // the amount typed is the full total; the part added automatically is counted on top, so store the rest
      await api("/api/items/goals", { method: "PATCH", body: { id: goal.id, name: f.name.trim() || goal.name, target: Number(f.target) || 0, saved: (Number(f.saved) || 0) - linked, due: f.due || "" } });
      onDone("Goal updated");
    } catch (e) { setErr(e.message); }
  }
  async function del() {
    if (!confirm(`Delete ${goal.name}?`)) return;
    await api(`/api/items/goals?id=${goal.id}`, { method: "DELETE" }); onDone("Goal deleted");
  }
  return (
    <Sheet title={`Edit ${goal.name}`} onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Goal name</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="grid2">
          <div className="field"><label>Saved so far</label><input inputMode="decimal" value={f.saved} onChange={num("saved")} /></div>
          <div className="field"><label>Goal amount</label><input inputMode="decimal" value={f.target} onChange={num("target")} /></div>
        </div>
        <div className="field"><label>Target date (optional)</label><input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save}>Save</button>
        <button className="btn danger" onClick={del}><Icon name="trash" size={18} /> Delete goal</button>
      </div>
    </Sheet>
  );
}

function LinkGoal({ goal, lines, onClose, onSave }) {
  const [cid, setCid] = useState(goal.category_id ? String(goal.category_id) : "");
  return (
    <Sheet title={`Add to ${goal.name} automatically`} onClose={onClose}>
      <div className="stack">
        <div className="small muted">Pick the budget line you use for this saving (like Fidelity or Savings). From now on, every transaction you put on that line adds to this goal. Money taken back out comes off.</div>
        <CatSelect value={cid} onChange={setCid} categories={lines} empty="Not linked" />
        <button className="btn" onClick={() => onSave(cid)}>Save</button>
      </div>
    </Sheet>
  );
}

function AmountSheet({ title, onClose, onSave }) {
  const [v, setV] = useState("");
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Amount</label><input autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))} /></div>
        <button className="btn" disabled={!Number(v)} onClick={() => onSave(Number(v))}>Save</button>
      </div>
    </Sheet>
  );
}
