"use client";
import { useEffect, useRef, useState } from "react";
import { api, money, monthLabel, Icon, Sheet, Donut, fmtDate } from "./ui";
import CategorySheet from "./CategorySheet";
import { CategoryEditor, GroupEditor, MainCategoryEditor, MoveArrows, moveLine } from "./Categories";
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

  if (!data) return <div className="page"><div className="empty"><span className="spin" /></div></div>;

  const status = data.month?.status;
  const exp = data.categories.filter((c) => c.kind === "expense");
  const inc = data.categories.filter((c) => c.kind === "income");
  const groups = [...new Set(exp.map((c) => c.grp))];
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

      <Group onAdd={(g) => setCatEdit({ group: g })} onRenameGroup={setGroupEdit} ym={ym} title="Income" items={inc} income open={openGroups.Income !== false} toggle={() => setOpenGroups({ ...openGroups, Income: openGroups.Income === false })} onEdit={setEditing} onView={setCatView} showCash={user.prefs?.showCash !== false} />
      {groups.map((g) => (
        <Group onAdd={(g) => setCatEdit({ group: g })} onRenameGroup={setGroupEdit} ym={ym} key={g} title={g} items={exp.filter((c) => c.grp === g)} open={openGroups[g] !== false}
          toggle={() => setOpenGroups({ ...openGroups, [g]: openGroups[g] === false })} onEdit={setEditing} onView={setCatView} showCash={user.prefs?.showCash !== false} />
      ))}

      <button className="btn secondary" onClick={() => setMainAdd(true)}><Icon name="plus" size={18} /> Add main category</button>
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

function Group({ ym, title, items, open, toggle, onEdit, onView, income, onAdd, onRenameGroup , showCash = true }) {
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
  return (
    <div className="card">
      <button className="group-head" style={{ width: "100%" }} onClick={toggle}>
        <span className="row" style={{ gap: 8 }}><span className={"chev" + (open ? " open" : "")}><Icon name="chevR" size={16} /></span><span className="group-title">{title}</span></span>
        <span className="small muted num">{money(actual)} / {money(planned)}</span>
      </button>
      {open && <div className="row" style={{ justifyContent: "flex-start", gap: 16, margin: "-4px 0 6px" }}>
        <button className="small link" onClick={() => onAdd(title)}>＋ Add category</button>
        <button className="small link" onClick={() => onRenameGroup(title)}>Rename</button>
        {items.length > 1 && <button className="small link" style={moving ? { color: "var(--good)" } : {}} onClick={() => setMoving(moving ? null : items.map((c) => c.id))}>{moving ? "✓ Done" : "⇅ Reorder"}</button>}
      </div>}
      {open && moving && shown.map((c, i) => (
        <div key={c.id} className="row" style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
          <b style={{ fontWeight: 600 }}>{c.name}</b>
          <span className="row" style={{ gap: 6 }}>
            <button className="icon-btn" aria-label={`Move ${c.name} up`} disabled={i === 0} style={{ opacity: i === 0 ? 0.3 : 1 }} onClick={() => move(i, -1)}>▲</button>
            <button className="icon-btn" aria-label={`Move ${c.name} down`} disabled={i === shown.length - 1} style={{ opacity: i === shown.length - 1 ? 0.3 : 1 }} onClick={() => move(i, 1)}>▼</button>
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
                  : c.parts?.length > 1 ? <div className="small muted" style={{ fontWeight: 500 }}>{c.parts.map((p) => fmtDate(p.date)).join(" · ")}</div> : null}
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
  const [v, setV] = useState(String(cat.planned || ""));
  const [err, setErr] = useState("");
  async function save() {
    try { await api("/api/budget", { body: { ym, category_id: cat.id, planned: Number(v) || 0 } }); onDone(); }
    catch (e) { setErr(e.message); }
  }
  return (
    <Sheet title={cat.name} onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Planned this month</label>
          <input autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))} onKeyDown={(e) => e.key === "Enter" && save()} /></div>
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
  const [ordering, setOrdering] = useState(null); // main category being reordered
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
  const total = (id) => (parts[id] ? r2(parts[id].reduce((s, p) => s + (Number(p.amount) || 0), 0)) : Number(vals[id]) || 0);
  const sum = (kind) => (items || []).filter((i) => i.kind === kind).reduce((s, i) => s + total(i.id), 0);
  const left = r2(sum("income") - sum("expense"));
  const setPart = (id, j, k, v) => setParts({ ...parts, [id]: parts[id].map((p, n) => (n === j ? { ...p, [k]: v } : p)) });
  function removePart(id, j) {
    const rest = parts[id].filter((_, n) => n !== j);
    const next = { ...parts };
    if (rest.length) next[id] = rest; else { delete next[id]; setVals({ ...vals, [id]: "0" }); }
    setParts(next);
  }
  function addPart(id) {
    const list = parts[id];
    if (list) return setParts({ ...parts, [id]: [...list, { date: "", amount: "" }] });
    setParts({ ...parts, [id]: [{ date: `${ym}-01`, amount: vals[id] || "" }] }); // start a breakdown with the current amount
  }
  // the first two dates this month for a weekday — for "every 2 weeks", pick which one starts it
  const firstTwo = (wd) => { const out = []; for (let d = 1; d <= 14; d++) { const dt = new Date(`${ym}-${String(d).padStart(2, "0")}T12:00:00`); if (dt.getDay() === Number(wd)) out.push(`${ym}-${String(d).padStart(2, "0")}`); } return out; };
  function setRep(id, change) {
    const cur = { freq: "weekly", weekday: 5, amount: "", ...reps[id], ...change };
    if (cur.freq === "biweekly" && (!cur.anchor || new Date(cur.anchor + "T12:00:00").getDay() !== Number(cur.weekday))) cur.anchor = firstTwo(cur.weekday)[0];
    const dates = occurrences({ freq: cur.freq, weekday: Number(cur.weekday), anchor: cur.anchor }, ym);
    setReps({ ...reps, [id]: cur });
    setParts({ ...parts, [id]: dates.map((date) => ({ date, amount: cur.amount })) });
  }
  function stopRep(id) { const r = { ...reps }; delete r[id]; setReps(r); }
  async function go() {
    setBusy(true); setErr("");
    const amounts = Object.fromEntries(items.map((i) => [i.id, total(i.id)]));
    if (Object.values(parts).some((list) => list.some((p) => Number(p.amount) && !p.date))) { setErr("Pick a date for every amount"); setBusy(false); return; }
    try { await api("/api/month/start", { body: { ym, amounts, parts, repeats: reps } }); onDone(); }
    catch (e) { setErr(e.message); setBusy(false); }
  }
  const groups = items ? [...new Set(items.map((i) => i.grp))] : [];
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
              <button className="small link" onClick={startOver}>Start over</button>
            </span>
          </div>
          {groups.map((g) => {
            const list = items.filter((i) => i.grp === g);
            const inc = list[0]?.kind === "income";
            return (
              <div key={g} className="plan-card">
                <div className="plan-head">
                  <span className="plan-title">{g}</span>
                  <span className="plan-col">Planned</span>
                </div>
                {ordering === g ? list.map((i, n, arr) => (
                  <div key={i.id} className="plan-row">
                    <span className="plan-name">{i.name}</span>
                    <MoveArrows name={i.name} first={n === 0} last={n === arr.length - 1} onMove={(d) => { const next = moveLine(items, i.id, d); if (next) setItems(next); }} />
                  </div>
                )) : list.map((i) => (
                  <div key={i.id} className="plan-item">
                    <div className="plan-row">
                      <button className="plan-name" onClick={() => toggle(i.id)}>
                        {i.name}
                        <span className="plan-sub">{reps[i.id] ? `${reps[i.id].freq === "weekly" ? "Weekly" : "Every 2 weeks"} on ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][reps[i.id].weekday]}` : parts[i.id]?.length > 1 ? parts[i.id].map((p) => (p.date ? fmtDate(p.date) : "?")).join(" · ") : parts[i.id]?.length === 1 && parts[i.id][0].date ? `Due ${fmtDate(parts[i.id][0].date)}` : i.basis === "no history" || i.basis === "new category" ? "" : i.basis}</span>
                      </button>
                      {parts[i.id] ? (
                        <button className={"plan-amt num" + (inc ? " inc" : "")} onClick={() => toggle(i.id)}>{money(total(i.id), true)}</button>
                      ) : (
                        <input className={"plan-amt num" + (inc ? " inc" : "")} inputMode="decimal" placeholder="$0.00"
                          value={focusId === i.id ? (vals[i.id] ?? "") : vals[i.id] ? money(Number(vals[i.id]), true) : ""}
                          onFocus={(e) => { setFocusId(i.id); setTimeout(() => e.target.select(), 0); }} onBlur={() => setFocusId(null)} onChange={(e) => setVals({ ...vals, [i.id]: e.target.value.replace(/[^\d.]/g, "") })} />
                      )}
                    </div>
                    {openLine[i.id] && (
                      <div className="plan-more stack">
                        {(parts[i.id] || []).map((p, j) => (
                          <div key={j} className="row" style={{ gap: 8 }}>
                            <input type="date" style={{ flex: 1 }} value={p.date} onChange={(e) => setPart(i.id, j, "date", e.target.value)} />
                            <input style={{ width: 96, textAlign: "right" }} inputMode="decimal" value={p.amount} placeholder="0" onChange={(e) => setPart(i.id, j, "amount", e.target.value.replace(/[^\d.]/g, ""))} />
                            <button className="icon-btn" aria-label="Remove date" onClick={() => removePart(i.id, j)}><Icon name="x" size={14} /></button>
                          </div>
                        ))}
                        <div className="row" style={{ justifyContent: "flex-start", gap: 16 }}>
                          <button className="small link" onClick={() => addPart(i.id)}>{parts[i.id] ? "+ Add a date" : "+ Split by date"}</button>
                          <button className="small link" onClick={() => reps[i.id] ? setReps({ ...reps, [i.id]: { ...reps[i.id], open: !reps[i.id].open } }) : setRep(i.id, { open: true, amount: parts[i.id]?.[0]?.amount || vals[i.id] || "" })}>↻ Repeats weekly / every 2 weeks</button>
                        </div>
                        {reps[i.id]?.open && (
                          <div className="card flat stack" style={{ padding: 10, gap: 8 }}>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {[["weekly", "Weekly"], ["biweekly", "Every 2 weeks"]].map(([k, l]) => <button key={k} className="chip" style={reps[i.id].freq === k ? ON : {}} onClick={() => setRep(i.id, { freq: k })}>{l}</button>)}
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, n) => <button key={d} className="chip" style={Number(reps[i.id].weekday) === n ? ON : {}} onClick={() => setRep(i.id, { weekday: n })}>{d}</button>)}
                            </div>
                            {reps[i.id].freq === "biweekly" && (
                              <div className="row" style={{ justifyContent: "flex-start", gap: 6, flexWrap: "wrap" }}>
                                <span className="small muted">First one this month:</span>
                                {firstTwo(reps[i.id].weekday).map((d) => <button key={d} className="chip" style={reps[i.id].anchor === d ? ON : {}} onClick={() => setRep(i.id, { anchor: d })}>{fmtDate(d)}</button>)}
                              </div>
                            )}
                            <div className="row" style={{ gap: 8 }}>
                              <span className="small muted" style={{ flex: 1 }}>Amount each time</span>
                              <input style={{ width: 110, textAlign: "right" }} inputMode="decimal" placeholder="0" value={reps[i.id].amount} onChange={(e) => setRep(i.id, { amount: e.target.value.replace(/[^\d.]/g, "") })} />
                            </div>
                            <div className="row">
                              <button className="small link" style={{ color: "var(--bad)" }} onClick={() => stopRep(i.id)}>Doesn't repeat</button>
                              <button className="small link" onClick={() => setReps({ ...reps, [i.id]: { ...reps[i.id], open: false } })}>✓ Done</button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                <div className="plan-foot">
                  <button className="small link" onClick={() => setAdding({ group: g })}>Add Item</button>
                  {list.length > 1 && <button className="small link" style={ordering === g ? { color: "var(--good)" } : {}} onClick={() => setOrdering(ordering === g ? null : g)}>{ordering === g ? "✓ Done" : "⇅ Reorder"}</button>}
                  <span className="small muted num">{money(groupTotal(g), true)}</span>
                </div>
              </div>
            );
          })}
          <button className="plan-add" onClick={() => setAdding({ group: "" })}><Icon name="plus" size={16} /> Add Group</button>
          {err && <div className="error">{err}</div>}
          <div className="plan-go"><button className="btn" onClick={go} disabled={busy}>{busy ? <span className="spin" /> : `Start ${name}`}</button></div>
        </div>
      )}
      {adding && <CategoryEditor categories={items || []} defaultGroup={adding.group || undefined} onClose={() => setAdding(false)} onSaved={(c) => {
        setAdding(false);
        if (c) { setItems([...items, { ...c, suggested: 0, basis: "new category", parts: null }]); setVals({ ...vals, [c.id]: "" }); }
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
