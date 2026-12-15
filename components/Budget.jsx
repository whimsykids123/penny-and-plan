"use client";
import { useEffect, useRef, useState } from "react";
import { api, money, monthLabel, Icon, Sheet, Donut, fmtDate } from "./ui";
import CategorySheet from "./CategorySheet";
import { CategoryEditor, GroupEditor, MainCategoryEditor, MoveArrows, moveLine, catsChanged, MoveToSheet } from "./Categories";
import { describe, occurrences } from "@/lib/schedule";

export default function Budget({ openHistory, openStatement, ym, data, user, theme, refresh, toast, goTo, openTx }) {
  const [openGroups, setOpenGroups] = useState({});
  const [editing, setEditing] = useState(null);
  const [starting, setStarting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [catView, setCatView] = useState(null);
  const [bills, setBills] = useState([]);
  const [catEdit, setCatEdit] = useState(null); // {cat?, group?}
  const [groupEdit, setGroupEdit] = useState(null);
  const [mainAdd, setMainAdd] = useState(false);
  const { name } = monthLabel(ym);

  useEffect(() => { api("/api/items/bills").then((r) => setBills(r.items)).catch(() => {}); }, [ym, data]);
  const [draftLines, setDraftLines] = useState(0);
  useEffect(() => { api("/api/draft").then((r) => setDraftLines(r.draft ? r.draft.rows.length : 0)).catch(() => {}); }, [data]);

  const [groupOrder, setGroupOrder] = useState(null);
  const [timeline, setTimeline] = useState(false);
  const [moveCat, setMoveCat] = useState(null);
  if (!data) return <div className="page"><div className="empty"><span className="spin" /></div></div>;

  const status = data.month?.status;
  const exp = data.categories.filter((c) => c.kind === "expense");
  const inc = data.categories.filter((c) => c.kind === "income");
  const saved = [...new Set(exp.map((c) => c.grp))];
  // just-moved order shows right away, until the refreshed data catches up
  const groups = groupOrder && groupOrder.length === saved.length && saved.every((g) => groupOrder.includes(g)) ? groupOrder : saved;
  function moveGroup(g, d) {
    const order = [...groups], i = order.indexOf(g), j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setGroupOrder(order);
    const all = [...new Set(data.categories.map((c) => c.grp))];
    const full = [...all.filter((x) => !order.includes(x)), ...order]; // income stays on top
    api("/api/categories", { method: "PATCH", body: { groupOrder: full } }).then(() => { catsChanged(); refresh(); }).catch((e) => toast(e.message));
  }
  const t = data.totals;
  const colors = theme.chart;
  const segs = exp.filter((c) => c.actual > 0).sort((a, b) => b.actual - a.actual);
  const top = segs.slice(0, 6);
  const rest = segs.slice(6).reduce((s, c) => s + c.actual, 0);
  const donut = [...top.map((c, i) => ({ value: c.actual, color: colors[i % colors.length], name: c.name })), ...(rest > 0 ? [{ value: rest, color: "var(--muted)", name: "Other" }] : [])];

  // upcoming bills in the next 10 days (only for current calendar month)
  const now = new Date();
  const isCurrent = ym === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const upcoming = isCurrent ? bills.filter((b) => b.due_day >= now.getDate() && b.due_day - now.getDate() <= 10) : [];

  const banners = (
    <>
      {draftLines > 0 && (
        <button className="banner warn" onClick={openStatement}>
          <Icon name="inbox" /><span className="grow">Unfinished statement ({draftLines} lines) — tap to continue</span><Icon name="chevR" size={16} />
        </button>
      )}
      {data.review > 0 && (
        <button className="banner warn" onClick={() => goTo("activity", "review")}>
          <Icon name="inbox" /><span className="grow">{data.review} transaction{data.review > 1 ? "s need" : " needs"} review</span><Icon name="chevR" size={16} />
        </button>
      )}
      {status === "open" && data.uncategorized > 0 && (
        <button className="banner" onClick={() => goTo("activity", "uncategorized")}>
          <Icon name="list" /><span className="grow">{data.uncategorized} uncategorized</span><Icon name="chevR" size={16} />
        </button>
      )}
    </>
  );

  if (!status) {
    return (
      <div className="page">
        {banners}
        <div className="card" style={{ textAlign: "center", padding: "34px 20px" }}>
          <div className="tx-icon" style={{ margin: "0 auto 12px", width: 56, height: 56, borderRadius: 18 }}><Icon name="play" size={24} /></div>
          <div className="big">Start {name}</div>
          <p className="muted" style={{ margin: "6px 0 18px" }}>We'll suggest amounts based on what you actually spent in past months. You can adjust anything.</p>
          <button className="btn" onClick={() => setStarting(true)}>Start {name}</button>
          <button className="btn ghost" style={{ marginTop: 10 }} onClick={openHistory}><Icon name="inbox" size={18} /> Upload past statements first</button>
          <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => window.dispatchEvent(new Event("pp:import"))}><Icon name="inbox" size={18} /> Bring in from EveryDollar or a spreadsheet</button>
        </div>
        {starting && <StartSheet ym={ym} style={user.budget_style} onClose={() => setStarting(false)} onDone={() => { setStarting(false); refresh(); toast(`${name} started`); }} />}
      </div>
    );
  }

  if (status === "closed") return <ClosedView ym={ym} data={data} refresh={refresh} toast={toast} />;

  return (
    <div className="page">
      {banners}

      {user.budget_style === "zero" && !(user.prefs?.hideHome || []).includes("banner") && (
        t.leftToBudget === 0 ? (
          <div className="banner good"><Icon name="check" /><span className="grow">Every dollar has a job</span></div>
        ) : (
          <div className={"banner" + (t.leftToBudget < 0 ? " warn" : "")}>
            <Icon name="target" />
            <span className="grow">{t.leftToBudget > 0 ? <><b className="num">{money(t.leftToBudget)}</b> left to budget</> : <><b className="num">{money(-t.leftToBudget)}</b> over budget — trim a category</>}</span>
          </div>
        )
      )}

      {!(user.prefs?.hideHome || []).includes("chart") && <div className="card">
        <div className="donut-wrap">
          <Donut segments={donut} size={150} thickness={18}>
            <div>
              <div className="small muted">Left to spend</div>
              <div className={"num " + (t.leftToSpend < 0 ? "bad" : "")} style={{ fontSize: 22, fontWeight: 800 }}>{money(t.leftToSpend)}</div>
              <div className="small muted num">of {money(t.expensePlanned)}</div>
            </div>
          </Donut>
          <div className="legend">
            {donut.length === 0 && <span className="small muted">No spending yet this month.</span>}
            {donut.map((s, i) => (
              <div key={i} className="legend-item"><span className="sw" style={{ background: s.color }} /><span className="nm">{s.name}</span><b className="num">{money(s.value)}</b></div>
            ))}
          </div>
        </div>
        <div className="grid2" style={{ marginTop: 14 }}>
          <div className="card flat" style={{ padding: 12 }}><div className="small muted">Income</div><div className="num" style={{ fontWeight: 800, fontSize: 18 }}>{money(t.incomeActual)}</div><div className="small muted num">of {money(t.incomePlanned)} planned</div></div>
          <div className="card flat" style={{ padding: 12 }}><div className="small muted">Spent</div><div className="num" style={{ fontWeight: 800, fontSize: 18 }}>{money(t.expenseActual)}</div><div className="small muted num">of {money(t.expensePlanned)} planned</div></div>
        </div>
      </div>}

      {upcoming.length > 0 && !(user.prefs?.hideHome || []).includes("bills") && (
        <div className="card">
          <h3><Icon name="bell" size={13} /> Bills coming up</h3>
          {upcoming.map((b) => (
            <div key={b.id} className="row" style={{ padding: "6px 0" }}>
              <span><b>{b.name}</b> <span className="small muted">{b.due_day === now.getDate() ? "today" : `in ${b.due_day - now.getDate()} days`}{b.autopay ? " · autopay" : ""}</span></span>
              <b className="num">{money(b.amount)}</b>
            </div>
          ))}
        </div>
      )}

      <Group onMoveTo={setMoveCat} onEditCat={(c) => setCatEdit({ cat: c })} onRemoved={refresh} onAdd={(g) => setCatEdit({ group: g })} onRenameGroup={setGroupEdit} ym={ym} title="Income" items={inc} income open={openGroups.Income !== false} toggle={() => setOpenGroups({ ...openGroups, Income: openGroups.Income === false })} onEdit={setEditing} onView={setCatView} showCash={user.prefs?.showCash !== false} />
      {groups.map((g, gi) => (
        <Group onMoveTo={setMoveCat} onEditCat={(c) => setCatEdit({ cat: c })} onRemoved={refresh} onMoveGroup={(d) => moveGroup(g, d)} first={gi === 0} last={gi === groups.length - 1} onAdd={(g) => setCatEdit({ group: g })} onRenameGroup={setGroupEdit} ym={ym} key={g} title={g} items={exp.filter((c) => c.grp === g)} open={openGroups[g] !== false}
          toggle={() => setOpenGroups({ ...openGroups, [g]: openGroups[g] === false })} onEdit={setEditing} onView={setCatView} showCash={user.prefs?.showCash !== false} />
      ))}

      <button className="btn secondary" onClick={() => setTimeline(true)}><Icon name="list" size={18} /> Timeline</button>
      <button className="btn secondary" onClick={() => setMainAdd(true)}><Icon name="plus" size={18} /> Add main category</button>
      {moveCat && <MoveToSheet cat={moveCat} categories={data.categories} onClose={() => setMoveCat(null)} onSaved={(c) => { setMoveCat(null); refresh(); toast(`Moved to ${c.grp}`); }} />}
      {timeline && <Timeline title={`${name} timeline`} onClose={() => setTimeline(false)} rows={[...inc, ...exp].flatMap((c) => c.parts?.length ? c.parts.map((p) => ({ date: p.date, name: c.name, amount: Number(p.amount), income: c.kind === "income" })) : [{ date: null, name: c.name, amount: c.planned, income: c.kind === "income" }])} />}
      <button className="btn ghost" onClick={() => setClosing(true)}><Icon name="lock" size={18} /> Close {name}</button>
      {catEdit && <CategoryEditor cat={catEdit.cat} defaultGroup={catEdit.group} categories={data.categories} onClose={() => setCatEdit(null)} onSaved={() => { setCatEdit(null); refresh(); toast("Saved"); }} />}
      {groupEdit && <GroupEditor group={groupEdit} onClose={() => setGroupEdit(null)} onSaved={() => { setGroupEdit(null); refresh(); toast("Main category renamed"); }} />}
      {mainAdd && <MainCategoryEditor onClose={() => setMainAdd(false)} onSaved={() => { setMainAdd(false); refresh(); toast("Main category added"); }} />}

      {editing && <EditPlanned ym={ym} cat={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); refresh(); }} />}
      {closing && <CloseSheet ym={ym} data={data} onClose={() => setClosing(false)} goTo={goTo} onDone={() => { setClosing(false); refresh(); toast(`${name} closed`); }} />}
      {catView && <CategorySheet onEdit={(c) => { setCatView(null); setCatEdit({ cat: c }); }} ym={ym} cat={catView} onClose={() => setCatView(null)} openTx={openTx} refresh={refresh} toast={toast} />}
    </div>
  );
}

function Group({ ym, title, items, open, toggle, onEdit, onView, income, onAdd, onRenameGroup, onMoveGroup, first, last, onEditCat, onRemoved, onMoveTo, showCash = true }) {
  const planned = items.reduce((s, c) => s + c.planned, 0);
  const actual = items.reduce((s, c) => s + c.actual, 0);
  const [moving, setMoving] = useState(null); // ids in their new order while reordering
  const shown = moving ? moving.map((id) => items.find((c) => c.id === id)).filter(Boolean) : items;
  function move(i, d) {
    const ids = shown.map((c) => c.id), j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setMoving(ids);
    api("/api/categories", { method: "PATCH", body: { order: ids } }).then(() => window.dispatchEvent(new Event("pp:cats"))).catch(() => {});
  }
  async function removeLine(c) {
    if (!confirm(`Delete ${c.name}? Its past transactions are kept.`)) return;
    await api("/api/categories", { method: "PATCH", body: { id: c.id, archived: true } }).catch(() => {});
    setMoving(moving ? moving.filter((x) => x !== c.id) : null); catsChanged(); onRemoved?.();
  }
  async function removeGroup() {
    if (!confirm(`Delete ${title} and the ${items.length} ${items.length === 1 ? "category" : "categories"} inside it? Past transactions are kept.`)) return;
    await api("/api/categories", { method: "PATCH", body: { removeGroup: title } }).catch(() => {});
    setMoving(null); catsChanged(); onRemoved?.();
  }
  return (
    <div className="card">
      <div className="row" style={{ gap: 8 }}>
        <button className="group-head" style={{ flex: 1, minWidth: 0 }} onClick={toggle}>
          <span className="row" style={{ gap: 8 }}><span className={"chev" + (open ? " open" : "")}><Icon name="chevR" size={16} /></span><span className="group-title">{title}</span></span>
          <span className="small muted num">{money(actual)} / {money(planned)}</span>
        </button>
        {onMoveGroup && <MoveArrows name={title} first={first} last={last} onMove={onMoveGroup} />}
      </div>
      {open && <div className="row" style={{ justifyContent: "flex-start", gap: 16, margin: "-4px 0 6px" }}>
        <button className="small link" onClick={() => onAdd(title)}>＋ Add category</button>
        <button className="small link" onClick={() => onRenameGroup(title)}>Rename</button>
        <button className="small link" style={moving ? { color: "var(--good)" } : {}} onClick={() => setMoving(moving ? null : items.map((c) => c.id))}>{moving ? "✓ Done" : "✎ Edit"}</button>
        {moving && !income && <button className="small link" style={{ color: "var(--bad)" }} onClick={removeGroup}>Delete group</button>}
      </div>}
      {open && moving && shown.map((c, i) => (
        <div key={c.id} className="row" style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
          <b style={{ fontWeight: 600 }}>{c.name}</b>
          <span className="row" style={{ gap: 6 }}>
            <button className="icon-btn" aria-label={`Move ${c.name} up`} disabled={i === 0} style={{ opacity: i === 0 ? 0.3 : 1 }} onClick={() => move(i, -1)}>▲</button>
            <button className="icon-btn" aria-label={`Move ${c.name} down`} disabled={i === shown.length - 1} style={{ opacity: i === shown.length - 1 ? 0.3 : 1 }} onClick={() => move(i, 1)}>▼</button>
            <button className="icon-btn" aria-label={`Move ${c.name} to another main category`} onClick={() => onMoveTo?.(c)}>⇄</button>
            <button className="icon-btn" aria-label={`Rename ${c.name}`} onClick={() => onEditCat?.(c)}><Icon name="pen" size={15} /></button>
            <button className="icon-btn" aria-label={`Delete ${c.name}`} style={{ color: "var(--bad)" }} onClick={() => removeLine(c)}><Icon name="trash" size={15} /></button>
          </span>
        </div>
      ))}
      {open && !moving && items.map((c) => {
        const pct = c.planned > 0 ? Math.min(100, (c.actual / c.planned) * 100) : c.actual > 0 ? 100 : 0;
        const over = !income && c.actual > c.planned;
        const left = c.planned - c.actual;
        return (
          <div className="cat" key={c.id}>
            <div className="cat-top">
              <button className="cat-name" style={{ textAlign: "left" }} onClick={() => onView(c)}>
                {c.name} <span className="chev" style={{ display: "inline-block", verticalAlign: "middle" }}><Icon name="chevR" size={14} /></span>
                {c.sched ? <div className="small muted" style={{ fontWeight: 500 }}>{describe(c.sched)} · {occurrences(c.sched, ym).length}× this month</div>
                  : c.parts?.length > 1 ? <div className="small muted" style={{ fontWeight: 500 }}>{c.parts.map((p) => fmtDate(p.date)).join(" · ")}</div>
                  : c.parts?.length === 1 ? <div className="small muted" style={{ fontWeight: 500 }}>{income ? "Expected" : "Due"} {fmtDate(c.parts[0].date)}</div> : null}
              </button>
              <button className="amount-btn num" onClick={() => onEdit(c)}>{money(c.planned)}</button>
            </div>
            <div className={"bar" + (over ? " over" : "")}><div style={{ width: pct + "%", background: income ? "var(--good)" : undefined }} /></div>
            <div className="cat-sub num">
              <span>{income ? "Received" : "Spent"} {money(c.actual)}{showCash && c.cash > 0 ? ` (${money(c.cash)} cash)` : ""}</span>
              <span className={over ? "bad" : ""}>{income ? (left > 0 ? `${money(left)} to come` : "Received ✓") : over ? `${money(-left)} over` : `${money(left)} left`}</span>
            </div>
          </div>
        );
      })}
      {open && items.length === 0 && <div className="small muted">No categories here yet.</div>}
    </div>
  );
}

function EditPlanned({ ym, cat, onClose, onDone }) {
  const [v, setV] = useState(cat.planned ? String(cat.planned) : "");
  const many = cat.parts?.length > 1 || !!cat.sched;
  const [date, setDate] = useState(cat.parts?.length === 1 ? cat.parts[0].date : "");
  const [err, setErr] = useState("");
  async function save() {
    try { await api("/api/budget", { body: { ym, category_id: cat.id, planned: Number(v) || 0, ...(many ? {} : { date: date || null }) } }); onDone(); }
    catch (e) { setErr(e.message); }
  }
  return (
    <Sheet title={cat.name} onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Planned this month</label>
          <input autoFocus inputMode="decimal" placeholder="0.00" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))} onKeyDown={(e) => e.key === "Enter" && save()} /></div>
        {!many && <div className="field"><label>{cat.kind === "income" ? "Date expected" : "Date due"}</label>
          <input type="date" value={date} min={`${ym}-01`} max={`${ym}-31`} onChange={(e) => setDate(e.target.value)} /></div>}
        <div className="small muted num">{cat.kind === "income" ? "Received" : "Spent"} so far: {money(cat.actual, true)}</div>
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save}>Save</button>
      </div>
    </Sheet>
  );
}

const ON = { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" };

export function StartSheet({ ym, style, onClose, onDone }) {
  const [items, setItems] = useState(null);
  const [vals, setVals] = useState({});
  const [parts, setParts] = useState({}); // category id → [{ date, amount }]
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [reps, setReps] = useState({});
  const [ordering, setOrdering] = useState(null); // main category being edited (move, rename, remove)
  const [renaming, setRenaming] = useState(null); // main category being renamed
  const [newGroup, setNewGroup] = useState(false);
  const [showTl, setShowTl] = useState(false);
  const [repPop, setRepPop] = useState(null); // { id, was: { reps, parts, vals } } — the repeat pop-up
  const [editCat, setEditCat] = useState(null); // line being renamed
  const [moveTo, setMoveTo] = useState(null); // line being moved to another main category
  const [openLine, setOpenLine] = useState({}); // lines showing their dates
  const [focusId, setFocusId] = useState(null); // amount being typed
  const [saveState, setSaveState] = useState("");
  const loaded = useRef(false), timer = useRef(null); // category id → { freq, weekday, anchor, amount, open }
  const { name } = monthLabel(ym);
  useEffect(() => {
    Promise.all([api(`/api/month/suggest?ym=${ym}`), api(`/api/month/draft?ym=${ym}`).catch(() => ({}))]).then(([r, d]) => {
      setItems(r.items);
      const saved = d.draft?.data;
      if (saved) {
        // pick up where you left off (lines added since then start at their suggestion)
        setVals({ ...Object.fromEntries(r.items.map((i) => [i.id, String(i.suggested || "")])), ...saved.vals });
        setParts(saved.parts || {}); setReps(saved.reps || {});
        setSaveState("restored");
      } else {
        setVals(Object.fromEntries(r.items.map((i) => [i.id, String(i.suggested || "")])));
        setParts(Object.fromEntries(r.items.filter((i) => i.parts?.length).map((i) => [i.id, i.parts.map((p) => ({ date: p.date, amount: String(p.amount) }))])));
        setReps(Object.fromEntries(r.items.filter((i) => ["weekly", "biweekly"].includes(i.sched?.freq)).map((i) => [i.id, { freq: i.sched.freq, weekday: i.sched.weekday ?? 5, anchor: i.sched.anchor, amount: String(i.sched.amount || "") }])));
      }
      setTimeout(() => { loaded.current = true; }, 0);
    }).catch((e) => setErr(e.message));
  }, [ym]);
  // save every change (half a second after you stop typing), so leaving doesn't lose anything
  useEffect(() => {
    if (!loaded.current) return;
    setSaveState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api("/api/month/draft", { method: "PUT", body: { ym, data: { vals, parts, reps } } }).then(() => setSaveState("saved")).catch(() => setSaveState(""));
    }, 500);
    return () => clearTimeout(timer.current);
  }, [vals, parts, reps]);
  async function startOver() {
    if (!confirm("Throw away your changes and go back to the suggestions?")) return;
    clearTimeout(timer.current); loaded.current = false;
    await api(`/api/month/draft?ym=${ym}`, { method: "DELETE" }).catch(() => {});
    setItems(null); setSaveState("");
    const r = await api(`/api/month/suggest?ym=${ym}`);
    setItems(r.items);
    setVals(Object.fromEntries(r.items.map((i) => [i.id, String(i.suggested || "")])));
    setParts(Object.fromEntries(r.items.filter((i) => i.parts?.length).map((i) => [i.id, i.parts.map((p) => ({ date: p.date, amount: String(p.amount) }))])));
    setReps({});
    setTimeout(() => { loaded.current = true; }, 0);
  }
  const r2 = (n) => Math.round(n * 100) / 100;
  // a zero shows as the gray placeholder, so there's nothing to delete before typing
  const no0 = (v) => (v == null || /^0+(\.0+)?$/.test(String(v)) ? "" : String(v));
  const total = (id) => (parts[id] ? r2(parts[id].reduce((s, p) => s + (Number(p.amount) || 0), 0)) : Number(vals[id]) || 0);
  const sum = (kind) => (items || []).filter((i) => i.kind === kind).reduce((s, i) => s + total(i.id), 0);
  const left = r2(sum("income") - sum("expense"));
  const setPart = (id, j, k, v) => setParts({ ...parts, [id]: parts[id].map((p, n) => (n === j ? { ...p, [k]: v } : p)) });
  function removePart(id, j) {
    const rest = parts[id].filter((_, n) => n !== j);
    const next = { ...parts };
    if (rest.length) next[id] = rest; else { delete next[id]; setVals({ ...vals, [id]: no0(parts[id][0]?.amount) }); }
    setParts(next);
  }
  const amtOf = (id) => (parts[id]?.length === 1 ? parts[id][0].amount : vals[id]);
  function setAmt(id, v) {
    if (parts[id]?.length === 1) setParts({ ...parts, [id]: [{ ...parts[id][0], amount: v }] });
    setVals({ ...vals, [id]: v });
  }
  function addPart(id) {
    const list = parts[id];
    if (list) return setParts({ ...parts, [id]: [...list, { date: "", amount: "" }] });
    setParts({ ...parts, [id]: [{ date: `${ym}-01`, amount: vals[id] || "" }] }); // start a breakdown with the current amount
  }
  // the first two dates this month for a weekday — for "every 2 weeks", pick which one starts it
  const firstTwo = (wd) => { const out = []; for (let d = 1; d <= 14; d++) { const dt = new Date(`${ym}-${String(d).padStart(2, "0")}T12:00:00`); if (dt.getDay() === Number(wd)) out.push(`${ym}-${String(d).padStart(2, "0")}`); } return out; };
  function setRep(id, change) {
    // the first time, remember how the line looked so "Undo repeat" can put it back
    const prev = reps[id] ? reps[id].prev : { val: vals[id] ?? "", parts: parts[id] || null };
    const cur = { freq: "weekly", weekday: 5, amount: "", mode: "each", ...reps[id], ...change, prev };
    if (cur.freq === "biweekly" && (!cur.anchor || new Date(cur.anchor + "T12:00:00").getDay() !== Number(cur.weekday))) cur.anchor = firstTwo(cur.weekday)[0];
    const dates = occurrences({ freq: cur.freq, weekday: Number(cur.weekday), anchor: cur.anchor }, ym);
    let amts = dates.map(() => cur.amount);
    if (cur.mode === "total" && dates.length) {
      // type the month's total → split evenly, last date takes the leftover cents
      const t = Number(cur.total) || 0, each = Math.floor((t / dates.length) * 100) / 100;
      amts = dates.map((_, n) => String(n === dates.length - 1 ? r2(t - each * (dates.length - 1)) : each));
      cur.amount = String(each);
    }
    setReps({ ...reps, [id]: cur });
    setParts({ ...parts, [id]: dates.map((date, n) => ({ date, amount: amts[n] })) });
  }
  // open the repeat pop-up; remember everything so Cancel can put it back
  function openRep(id) {
    setRepPop({ id, was: { reps, parts, vals } });
    if (!reps[id]) setRep(id, { mode: "total", total: String(total(id) || "") });
  }
  function cancelRep() { const w = repPop.was; setReps(w.reps); setParts(w.parts); setVals(w.vals); setRepPop(null); }
  // undo: back to exactly how the line was before it was set to repeat
  function stopRep(id) {
    const prev = reps[id]?.prev;
    const r = { ...reps }; delete r[id]; setReps(r);
    const p = { ...parts };
    if (prev?.parts) p[id] = prev.parts; else delete p[id];
    setParts(p);
    if (prev) setVals({ ...vals, [id]: prev.val });
  }
  async function go() {
    setBusy(true); setErr("");
    const amounts = Object.fromEntries(items.map((i) => [i.id, total(i.id)]));
    if (Object.values(parts).some((list) => list.some((p) => Number(p.amount) && !p.date))) { setErr("Pick a date for every amount"); setBusy(false); return; }
    // lines that used to repeat but were undone stop repeating
    const undone = Object.fromEntries(items.filter((i) => ["weekly", "biweekly"].includes(i.sched?.freq) && !reps[i.id]).map((i) => [i.id, { freq: "none" }]));
    const repeats = { ...undone, ...Object.fromEntries(Object.entries(reps).map(([k, { prev, open, ...r }]) => [k, r])) };
    try { await api("/api/month/start", { body: { ym, amounts, parts, repeats } }); onDone(); }
    catch (e) { setErr(e.message); setBusy(false); }
  }
  const groups = items ? [...new Set(items.map((i) => i.grp))] : [];
  // move a whole main category up or down, and save the order
  function moveGroup(g, d) {
    const order = [...groups], i = order.indexOf(g), j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setItems(order.flatMap((x) => items.filter((it) => it.grp === x)));
    api("/api/categories", { method: "PATCH", body: { groupOrder: order } }).then(catsChanged).catch((e) => setErr(e.message));
  }
  function forget(ids) {
    const drop = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !ids.includes(Number(k))));
    setItems(items.filter((it) => !ids.includes(it.id))); setVals(drop(vals)); setParts(drop(parts)); setReps(drop(reps));
  }
  async function removeLine(it) {
    if (!confirm(`Remove ${it.name}? Its past transactions are kept.`)) return;
    try { await api("/api/categories", { method: "PATCH", body: { id: it.id, archived: true } }); catsChanged(); forget([it.id]); }
    catch (e) { setErr(e.message); }
  }
  async function removeGroup(g) {
    const ids = items.filter((it) => it.grp === g).map((it) => it.id);
    if (!confirm(`Remove ${g} and the ${ids.length} ${ids.length === 1 ? "line" : "lines"} inside it? Past transactions are kept.`)) return;
    try { await api("/api/categories", { method: "PATCH", body: { removeGroup: g } }); catsChanged(); forget(ids); setOrdering(null); }
    catch (e) { setErr(e.message); }
  }
  const groupTotal = (g) => items.filter((i) => i.grp === g).reduce((s, i) => s + total(i.id), 0);
  const toggle = (id) => setOpenLine({ ...openLine, [id]: !openLine[id] });
  return (
    <Sheet title={`Start ${name}`} onClose={onClose} full>
      {!items ? <div className="empty"><span className="spin" /></div> : (
        <div className="stack">
          {/* always in view: how much is left to give a job */}
          <div className="plan-top">
            <span className={"plan-left num" + (left === 0 ? " zero" : left < 0 ? " over" : "")}>
              {left === 0 ? "It's a zero-based budget!" : left > 0 ? <><b>{money(left, true)}</b> left to budget</> : <><b>{money(-left, true)}</b> over budget</>}
            </span>
            <span className="row small muted" style={{ gap: 10 }}>
              <span>{saveState === "saving" ? "Saving…" : saveState ? "✓ Saved" : ""}</span>
              <button className="small link" onClick={() => setShowTl(true)}>Timeline</button>
              <button className="small link" onClick={startOver}>Start over</button>
            </span>
          </div>
          {groups.map((g, gi) => {
            const list = items.filter((i) => i.grp === g);
            const inc = list[0]?.kind === "income";
            return (
              <div key={g} className="plan-card">
                <div className="plan-head">
                  <span className="plan-title">{g}</span>
                  {ordering === g ? (
                    <span className="row" style={{ gap: 6 }}>
                      <MoveArrows name={g} first={gi === 0} last={gi === groups.length - 1} onMove={(d) => moveGroup(g, d)} />
                      <button className="icon-btn" aria-label={`Rename ${g}`} style={{ width: 34, height: 34 }} onClick={() => setRenaming(g)}><Icon name="pen" size={15} /></button>
                      <button className="icon-btn" aria-label={`Remove ${g}`} style={{ width: 34, height: 34, color: "var(--bad)" }} onClick={() => removeGroup(g)}><Icon name="trash" size={15} /></button>
                    </span>
                  ) : <span className="plan-col">Planned</span>}
                </div>
                {ordering === g ? list.map((i, n, arr) => (
                  <div key={i.id} className="plan-row">
                    <span className="plan-name">{i.name}</span>
                    <span className="row" style={{ gap: 6 }}>
                      <MoveArrows name={i.name} first={n === 0} last={n === arr.length - 1} onMove={(d) => { const next = moveLine(items, i.id, d); if (next) setItems(next); }} />
                      <button className="icon-btn" aria-label={`Move ${i.name} to another main category`} style={{ width: 34, height: 34 }} onClick={() => setMoveTo(i)}>⇄</button>
                      <button className="icon-btn" aria-label={`Rename ${i.name}`} style={{ width: 34, height: 34 }} onClick={() => setEditCat(i)}><Icon name="pen" size={15} /></button>
                      <button className="icon-btn" aria-label={`Remove ${i.name}`} style={{ width: 34, height: 34, color: "var(--bad)" }} onClick={() => removeLine(i)}><Icon name="trash" size={15} /></button>
                    </span>
                  </div>
                )) : list.map((i) => (
                  <div key={i.id} className="plan-item">
                    <div className="plan-row">
                      <button className="plan-name" onClick={() => toggle(i.id)}>
                        {i.name}
                        <span className="plan-sub">{reps[i.id] ? `${reps[i.id].freq === "weekly" ? "Weekly" : "Every 2 weeks"} on ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][reps[i.id].weekday]}` : parts[i.id]?.length > 1 ? parts[i.id].map((p) => (p.date ? fmtDate(p.date) : "?")).join(" · ") : parts[i.id]?.length === 1 && parts[i.id][0].date ? `${inc ? "Expected" : "Due"} ${fmtDate(parts[i.id][0].date)}` : <span style={{ color: "var(--primary)" }}>＋ Add a date</span>}</span>
                      </button>
                      {parts[i.id]?.length > 1 ? (
                        <button className={"plan-amt num" + (inc ? " inc" : "")} onClick={() => toggle(i.id)}>{money(total(i.id), true)}</button>
                      ) : (
                        <input className={"plan-amt num" + (inc ? " inc" : "")} inputMode="decimal" placeholder="$0.00"
                          value={focusId === i.id ? no0(amtOf(i.id)) : Number(amtOf(i.id)) ? money(Number(amtOf(i.id)), true) : ""}
                          onFocus={(e) => { setFocusId(i.id); setTimeout(() => e.target.select(), 0); }} onBlur={() => setFocusId(null)} onChange={(e) => setAmt(i.id, e.target.value.replace(/[^\d.]/g, ""))} />
                      )}
                    </div>
                    {openLine[i.id] && (
                      <div className="plan-more stack">
                        {!parts[i.id] && (
                          <div className="row" style={{ gap: 8 }}>
                            <input type="date" style={{ flex: 1 }} value="" min={`${ym}-01`} max={`${ym}-31`} onChange={(e) => e.target.value && setParts({ ...parts, [i.id]: [{ date: e.target.value, amount: vals[i.id] || "" }] })} />
                            <span className="small muted">{inc ? "Date expected" : "Date due"}</span>
                          </div>
                        )}
                        {(parts[i.id] || []).map((p, j) => (
                          <div key={j} className="row" style={{ gap: 8 }}>
                            <input type="date" style={{ flex: 1 }} value={p.date} onChange={(e) => setPart(i.id, j, "date", e.target.value)} />
                            <input style={{ width: 96, textAlign: "right" }} inputMode="decimal" value={no0(p.amount)} placeholder="0" onChange={(e) => setPart(i.id, j, "amount", e.target.value.replace(/[^\d.]/g, ""))} />
                            <button className="icon-btn" aria-label="Remove date" onClick={() => removePart(i.id, j)}><Icon name="x" size={14} /></button>
                          </div>
                        ))}
                        <div className="row" style={{ justifyContent: "flex-start", gap: 16 }}>
                          <button className="small link" onClick={() => addPart(i.id)}>{parts[i.id] ? "+ Add a date" : "+ Split by date"}</button>
                          <button className="small link" onClick={() => openRep(i.id)}>{reps[i.id] ? "↻ Change repeat" : "↻ Repeats weekly / every 2 weeks"}</button>
                          {reps[i.id] && <button className="small link" style={{ color: "var(--bad)" }} onClick={() => stopRep(i.id)}>↶ Undo repeat</button>}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                <div className="plan-foot">
                  <button className="small link" onClick={() => setAdding({ group: g })}>Add Item</button>
                  <button className="small link" style={ordering === g ? { color: "var(--good)" } : {}} onClick={() => setOrdering(ordering === g ? null : g)}>{ordering === g ? "✓ Done" : "✎ Edit"}</button>
                  <span className="small muted num">{money(groupTotal(g), true)}</span>
                </div>
              </div>
            );
          })}
          <button className="plan-add" onClick={() => setNewGroup(true)}><Icon name="plus" size={16} /> Add Group</button>
          {err && <div className="error">{err}</div>}
          <div className="plan-go"><button className="btn" onClick={go} disabled={busy}>{busy ? <span className="spin" /> : `Start ${name}`}</button></div>
        </div>
      )}
      {adding && <CategoryEditor categories={items || []} defaultGroup={adding.group || undefined} onClose={() => setAdding(false)} onSaved={(c) => {
        setAdding(false);
        if (c) { const at = items.map((x) => x.grp).lastIndexOf(c.grp); const next = [...items]; next.splice(at < 0 ? next.length : at + 1, 0, { ...c, suggested: 0, basis: "new category", parts: null }); setItems(next); setVals({ ...vals, [c.id]: "" }); }
      }} />}
      {newGroup && <MainCategoryEditor onClose={() => setNewGroup(false)} onSaved={async () => {
        setNewGroup(false);
        const r = await api(`/api/month/suggest?ym=${ym}`).catch(() => null);
        if (!r) return;
        const known = new Set(items.map((x) => x.id)), added = r.items.filter((x) => !known.has(x.id)).map((x) => ({ ...x, suggested: 0, basis: "new category", parts: null }));
        setItems([...items, ...added]); setVals({ ...vals, ...Object.fromEntries(added.map((x) => [x.id, ""])) });
      }} />}
      {editCat && <CategoryEditor cat={editCat} categories={items} onClose={() => setEditCat(null)} onSaved={(c) => {
        setEditCat(null);
        if (!c) forget([editCat.id]);
        else if (c.grp !== editCat.grp) { const rest = items.filter((x) => x.id !== c.id); const at = rest.map((x) => x.grp).lastIndexOf(c.grp); rest.splice(at < 0 ? rest.length : at + 1, 0, { ...editCat, ...c }); setItems(rest); }
        else setItems(items.map((x) => (x.id === c.id ? { ...x, ...c } : x)));
      }} />}
      {repPop && reps[repPop.id] && (() => {
        const id = repPop.id, r = reps[id], it = items.find((x) => x.id === id), had = !!repPop.was.reps[id];
        const L = ({ children }) => <div className="small muted" style={{ fontWeight: 700 }}>{children}</div>;
        return (
          <Sheet title={`${it?.name || ""} — repeats`} onClose={cancelRep}>
            <div className="stack">
              <L>How often</L>
              <div className="seg">
                {[["weekly", "Weekly"], ["biweekly", "Every 2 weeks"]].map(([k, l]) => <button key={k} className={r.freq === k ? "on" : ""} onClick={() => setRep(id, { freq: k })}>{l}</button>)}
              </div>
              <L>Which day</L>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, n) => <button key={d} className="chip" style={Number(r.weekday) === n ? ON : {}} onClick={() => setRep(id, { weekday: n })}>{d}</button>)}
              </div>
              {r.freq === "biweekly" && <>
                <L>First one this month</L>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {firstTwo(r.weekday).map((d) => <button key={d} className="chip" style={r.anchor === d ? ON : {}} onClick={() => setRep(id, { anchor: d })}>{fmtDate(d)}</button>)}
                </div>
              </>}
              <L>Amount</L>
              <div className="seg">
                <button className={r.mode === "total" ? "on" : ""} onClick={() => setRep(id, { mode: "total", total: String(total(id) || "") })}>Total for the month</button>
                <button className={r.mode !== "total" ? "on" : ""} onClick={() => setRep(id, { mode: "each" })}>Each time</button>
              </div>
              <input inputMode="decimal" placeholder="0.00" style={{ textAlign: "right", fontSize: 18 }}
                value={no0(r.mode === "total" ? r.total : r.amount)} onChange={(e) => setRep(id, r.mode === "total" ? { total: e.target.value.replace(/[^\d.]/g, "") } : { amount: e.target.value.replace(/[^\d.]/g, "") })} />
              <div className="card flat stack" style={{ padding: 10, gap: 4 }}>
                <L>This month: {(parts[id] || []).length} {(parts[id] || []).length === 1 ? "date" : "dates"}</L>
                {(parts[id] || []).map((p, n) => <div key={n} className="row small"><span>{fmtDate(p.date)}</span><span className="num">{money(Number(p.amount) || 0, true)}</span></div>)}
                <div className="row small" style={{ borderTop: "1px solid var(--line)", paddingTop: 4 }}><b>Total</b><b className="num">{money(total(id), true)}</b></div>
              </div>
              <button className="btn" onClick={() => setRepPop(null)}>Save</button>
              <div className="row">
                <button className="small link" onClick={cancelRep}>Cancel</button>
                {had && <button className="small link" style={{ color: "var(--bad)" }} onClick={() => { stopRep(id); setRepPop(null); }}>↶ Doesn't repeat</button>}
              </div>
            </div>
          </Sheet>
        );
      })()}
      {moveTo && <MoveToSheet cat={moveTo} categories={items} onClose={() => setMoveTo(null)} onSaved={(c) => {
        setMoveTo(null); setOrdering(c.grp);
        const rest = items.filter((x) => x.id !== c.id); const at = rest.map((x) => x.grp).lastIndexOf(c.grp);
        rest.splice(at < 0 ? rest.length : at + 1, 0, { ...moveTo, ...c }); setItems(rest);
      }} />}
      {showTl && <Timeline title={`${name} timeline`} onClose={() => setShowTl(false)} rows={(items || []).flatMap((i) => parts[i.id]?.length ? parts[i.id].map((p) => ({ date: p.date, name: i.name, amount: Number(p.amount) || 0, income: i.kind === "income" })) : [{ date: null, name: i.name, amount: Number(vals[i.id]) || 0, income: i.kind === "income" }])} />}
      {renaming && <GroupEditor group={renaming} onClose={() => setRenaming(null)} onSaved={() => {
        setRenaming(null);
        api("/api/categories").then((r) => { const byId = Object.fromEntries(r.items.map((x) => [x.id, x.grp])); setItems(items.map((x) => ({ ...x, grp: byId[x.id] || x.grp }))); setOrdering(null); }).catch(() => {});
      }} />}
    </Sheet>
  );
}

function CloseSheet({ ym, data, onClose, onDone, goTo }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const { name } = monthLabel(ym);
  const t = data.totals;
  async function go() {
    setBusy(true); setErr("");
    try { await api("/api/month/close", { body: { ym } }); onDone(); }
    catch (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <Sheet title={`Close ${name}`} onClose={onClose}>
      <div className="stack">
        {data.uncategorized > 0 ? (
          <>
            <div className="banner warn"><Icon name="list" /><span className="grow">{data.uncategorized} transaction{data.uncategorized > 1 ? "s are" : " is"} not categorized yet. Every transaction needs a category before closing.</span></div>
            <button className="btn" onClick={() => { onClose(); goTo("activity", "uncategorized"); }}>Categorize now</button>
          </>
        ) : (
          <>
            <div className="card">
              <h3>Summary</h3>
              <SummaryTable categories={data.categories} />
              <div className="row" style={{ marginTop: 12 }}><b>Net for the month</b><b className={"num " + (t.incomeActual - t.expenseActual >= 0 ? "good" : "bad")}>{money(t.incomeActual - t.expenseActual)}</b></div>
            </div>
            <p className="small muted">Closing locks {name}. Late transactions will wait in Review. You can reopen it if you need to.</p>
            {err && <div className="error">{err}</div>}
            <button className="btn" onClick={go} disabled={busy}>{busy ? <span className="spin" /> : <><Icon name="lock" size={18} /> Close & lock {name}</>}</button>
          </>
        )}
      </div>
    </Sheet>
  );
}

export function SummaryTable({ categories }) {
  const inc = categories.filter((c) => c.kind === "income");
  const exp = categories.filter((c) => c.kind === "expense" && (c.planned || c.actual));
  const row = (c) => {
    const diff = c.kind === "income" ? c.actual - c.planned : c.planned - c.actual;
    return <tr key={c.id}><td>{c.name}</td><td className="num">{money(c.planned)}</td><td className="num">{money(c.actual)}</td><td className={"num " + (diff < 0 ? "bad" : "good")}>{diff >= 0 ? "+" : ""}{money(diff)}</td></tr>;
  };
  return (
    <table className="sum">
      <thead><tr><th>Category</th><th>Planned</th><th>Actual</th><th>Diff</th></tr></thead>
      <tbody>
        {inc.map(row)}
        <tr><td colSpan={4} style={{ fontWeight: 800, textAlign: "left", paddingTop: 14 }}>Expenses</td></tr>
        {exp.map(row)}
      </tbody>
    </table>
  );
}

function ClosedView({ ym, data, refresh, toast }) {
  const { name } = monthLabel(ym);
  const t = data.month.summary?.totals || data.totals;
  const cats = data.month.summary?.categories || data.categories;
  const [busy, setBusy] = useState(false);
  async function reopen() {
    if (!confirm(`Reopen ${name}? You'll be able to make changes again.`)) return;
    setBusy(true);
    try { await api("/api/month/reopen", { body: { ym } }); refresh(); toast(`${name} reopened`); } catch (e) { toast(e.message); }
    setBusy(false);
  }
  const net = t.incomeActual - t.expenseActual;
  return (
    <div className="page">
      <div className="card" style={{ textAlign: "center" }}>
        <div className="pill closed" style={{ marginBottom: 10 }}><Icon name="lock" size={12} /> Closed {data.month.closed_at ? fmtDate(data.month.closed_at) : ""}</div>
        <div className="small muted">Net for {name}</div>
        <div className={"big num " + (net >= 0 ? "good" : "bad")}>{money(net)}</div>
        <div className="grid2" style={{ marginTop: 14 }}>
          <div><div className="small muted">Income</div><b className="num">{money(t.incomeActual)}</b></div>
          <div><div className="small muted">Spent</div><b className="num">{money(t.expenseActual)}</b></div>
        </div>
      </div>
      <div className="card"><h3>Planned vs actual</h3><SummaryTable categories={cats} /></div>
      <button className="btn ghost" onClick={reopen} disabled={busy}><Icon name="unlock" size={18} /> Reopen {name}</button>
    </div>
  );
}

// Every dated line in order, with what's left after each one
export function Timeline({ title, rows, onClose }) {
  const dated = rows.filter((r) => r.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (b.income ? 1 : 0) - (a.income ? 1 : 0)));
  const undated = rows.filter((r) => !r.date && r.amount);
  let bal = 0;
  return (
    <Sheet title={title} onClose={onClose} full>
      <div className="stack">
        <div className="small muted">Money in and out by date. "Left" is what you'd have after each one.</div>
        <div className="card" style={{ padding: 0 }}>
          <div className="tl-row tl-head"><span>Date</span><span>Item</span><span>Amount</span><span>Left</span></div>
          {dated.map((r, n) => { bal += r.income ? r.amount : -r.amount; return (
            <div key={n} className="tl-row">
              <span className="num">{fmtDate(r.date)}</span>
              <span>{r.name}</span>
              <span className="num" style={{ color: r.income ? "var(--good)" : undefined }}>{r.income ? "+" : "−"}{money(r.amount, true)}</span>
              <span className={"num" + (bal < 0 ? " bad" : "")}>{money(Math.round(bal * 100) / 100, true)}</span>
            </div>
          ); })}
          {!dated.length && <div className="empty small">No dates yet. Give each line a date and it shows up here.</div>}
        </div>
        {undated.length > 0 && <div className="card stack" style={{ gap: 6 }}>
          <b>No date yet</b>
          {undated.map((r, n) => <div key={n} className="row small"><span>{r.name}</span><span className="num">{money(r.amount, true)}</span></div>)}
        </div>}
      </div>
    </Sheet>
  );
}
