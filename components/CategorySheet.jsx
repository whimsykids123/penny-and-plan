"use client";
import { useEffect, useState } from "react";
import { api, money, fmtDate, Icon, Sheet, todayIso } from "./ui";
import TxRow from "./TxRow";
import { Manual } from "./AddSheet";
import { DAYS, FREQS, occurrences, describe, matchExpected, ord } from "@/lib/schedule";

// Tap a budget line: schedule (how often / which day), expected dates, and every transaction with its date
export default function CategorySheet({ ym, cat, status, onClose, openTx, refresh, toast, onEdit }) {
  const [items, setItems] = useState(null);
  const [sched, setSched] = useState(cat.sched || null);
  const [editing, setEditing] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [planned, setPlannedLocal] = useState(cat.planned);
  const [parts, setPartsLocal] = useState(cat.parts || null); // this month's dates and amounts
  const [editDates, setEditDates] = useState(null); // rows being edited
  const [addTx, setAddTx] = useState(null); // a transaction being added to this line
  const [allCats, setAllCats] = useState(null);
  const loadTx = () => api(`/api/transactions?ym=${ym}&category=${cat.id}`).then((r) => setItems(r.items));
  function openAdd(date, amount) {
    api("/api/categories").then((r) => setAllCats(r.items)).catch(() => setAllCats([cat]));
    const today = todayIso();
    setAddTx({ category_id: String(cat.id), dir: income ? "in" : "out", description: cat.name, cash: /cash/i.test(cat.name),
      date: date || (today.slice(0, 7) === ym ? today : `${ym}-01`), amount: amount ? String(Math.abs(amount)) : "" });
  }
  async function saveDates() {
    if (editDates.some((p) => Number(p.amount) && !p.date)) return toast("Pick a date for every amount");
    try {
      const r = await api("/api/budget", { body: { ym, category_id: cat.id, parts: editDates } });
      setPartsLocal(r.parts.length ? r.parts : null); setPlannedLocal(r.planned); setEditDates(null); refresh(); toast("Dates saved");
    } catch (e) { toast(e.message); }
  }
  const income = cat.kind === "income";

  useEffect(() => { loadTx(); }, [ym, cat.id]);

  const dates = parts?.length ? parts.map((p) => p.date) : occurrences(sched, ym);
  const amtAt = (n) => (parts?.length ? Number(parts[n]?.amount) || 0 : sched?.amount || 0);
  const startEdit = () => setEditDates((parts?.length ? parts : dates.map((d) => ({ date: d, amount: sched?.amount || "" }))).map((p) => ({ date: p.date, amount: String(p.amount || "") })));
  const expected = items ? matchExpected(dates, items, cat.kind) : [];
  const total = (items || []).reduce((s, t) => s + (income ? Number(t.amount) : -Number(t.amount)), 0);

  async function saveSched(s) {
    try {
      const r = await api("/api/categories", { method: "PATCH", body: { id: cat.id, sched: s, ym } });
      if (r.planned != null) setPlannedLocal(r.planned);
      setSched(s); setEditing(false); if (!s) setDismissed(true); refresh();
      toast(r.planned != null ? `${cat.name} set to ${money(r.planned)} for this month` : "Schedule saved");
    } catch (e) { toast(e.message); }
  }

  return (
    <Sheet title={cat.name} onClose={onClose} right={onEdit ? <button className="btn sm ghost" onClick={() => onEdit(cat)}><Icon name="pen" size={14} /> Edit</button> : null}>
      <div className="stack">
        <div className="grid2">
          <div className="card flat" style={{ padding: 12 }}><div className="small muted">Planned</div><b className="num" style={{ fontSize: 18 }}>{money(planned)}</b></div>
          <div className="card flat" style={{ padding: 12 }}><div className="small muted">{income ? "Received" : "Spent"}</div><b className="num" style={{ fontSize: 18 }}>{money(total, true)}</b></div>
        </div>
        <button className="btn" onClick={() => openAdd()}><Icon name="plus" size={18} /> Add transaction</button>

        {editDates && (
          <div className="card stack" style={{ gap: 8 }}>
            <h3 style={{ margin: 0 }}>{cat.name} — dates this month</h3>
            {editDates.map((p, j) => (
              <div key={j} className="row" style={{ gap: 8 }}>
                <input type="date" style={{ flex: 1 }} value={p.date} onChange={(e) => setEditDates(editDates.map((x, n) => (n === j ? { ...x, date: e.target.value } : x)))} />
                <input style={{ width: 100, textAlign: "right" }} inputMode="decimal" placeholder="0.00" value={/^0+(\.0+)?$/.test(p.amount) ? "" : p.amount} onChange={(e) => setEditDates(editDates.map((x, n) => (n === j ? { ...x, amount: e.target.value.replace(/[^\d.]/g, "") } : x)))} />
                <button className="icon-btn" aria-label="Remove this date" style={{ color: "var(--bad)" }} onClick={() => setEditDates(editDates.filter((_, n) => n !== j))}><Icon name="trash" size={15} /></button>
              </div>
            ))}
            <button className="small link" style={{ textAlign: "left" }} onClick={() => setEditDates([...editDates, { date: "", amount: editDates[editDates.length - 1]?.amount || "" }])}>＋ Add a date</button>
            <div className="row small"><b>Total</b><b className="num">{money(editDates.reduce((s, p) => s + (Number(p.amount) || 0), 0), true)}</b></div>
            <div className="grid2">
              <button className="btn ghost" onClick={() => setEditDates(null)}>Cancel</button>
              <button className="btn" onClick={saveDates}>Save</button>
            </div>
          </div>
        )}
        {/* schedule */}
        {editDates ? null : editing || (!sched && income && !dismissed && !parts?.length) ? (
          <ScheduleForm cat={cat} initial={sched} onSave={saveSched} onCancel={sched || !income ? () => setEditing(false) : null} income={income} />
        ) : sched ? (
          <div className="card">
            <div className="row" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}><Icon name="bell" size={13} /> {describe(sched)}{sched.amount ? ` · ${money(sched.amount, true)}` : ""}</h3>
              <span className="row" style={{ gap: 14 }}><button className="small link" onClick={startEdit}>✎ Edit dates</button><button className="small link" onClick={() => setEditing(true)}>Repeat</button></span>
            </div>
            {expected.length === 0 && <div className="small muted">Nothing scheduled this month.</div>}
            {expected.map((e, n) => (
              <div key={e.date + n} className="row" role={e.status !== "done" ? "button" : undefined} onClick={e.status !== "done" ? () => openAdd(e.date, amtAt(n)) : undefined} style={{ padding: "8px 0", borderTop: "1px solid var(--line)", cursor: e.status !== "done" ? "pointer" : undefined }}>
                <span>
                  <b style={{ fontWeight: 600 }}>{new Date(e.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</b>
                  <div className="small muted">{e.status === "done" ? `${income ? "Received" : "Paid"} ${fmtDate(e.tx.date)}` : e.status === "missed" ? `Not seen yet · tap to add` : `Expected · tap to add`}</div>
                </span>
                <span className="row" style={{ gap: 8 }}>
                  <b className="num">{money(e.tx ? Math.abs(e.tx.amount) : amtAt(n), true)}</b>
                  <span className={"pill " + (e.status === "done" ? "open" : e.status === "missed" ? "warn" : "")}>{e.status === "done" ? "✓" : e.status === "missed" ? "!" : "•"}</span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <button className="option" onClick={() => setEditing(true)}>
            <span className="oi"><Icon name="bell" /></span>
            <span><b>Is this a regular payment?</b><span className="small muted">Set how often and which day, and see each date this month.</span></span>
          </button>
        )}
        {!editDates && !sched && !parts?.length && (
          <button className="option" onClick={() => setEditDates([{ date: "", amount: planned ? String(planned) : "" }])}>
            <span className="oi"><Icon name="plus" /></span>
            <span><b>Add dates</b><span className="small muted">One-time or a few dates this month, each with its own amount.</span></span>
          </button>
        )}

        {!editDates && !sched && parts?.length > 0 && items && (
          <div className="card">
            <div className="row" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}><Icon name="bell" size={13} /> Planned dates</h3><button className="small link" onClick={startEdit}>✎ Edit dates</button></div>
            {matchExpected(parts.map((p) => p.date), items, cat.kind).map((e, n) => (
              <div key={e.date + n} className="row" role={e.status !== "done" ? "button" : undefined} onClick={e.status !== "done" ? () => openAdd(e.date, parts[n].amount) : undefined} style={{ padding: "8px 0", borderTop: "1px solid var(--line)", cursor: e.status !== "done" ? "pointer" : undefined }}>
                <span><b style={{ fontWeight: 600 }}>{new Date(e.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</b>
                  <div className="small muted">{e.status === "done" ? `${income ? "Received" : "Paid"} ${fmtDate(e.tx.date)}` : e.status === "missed" ? `Not seen yet · tap to add` : `Expected · tap to add`}</div></span>
                <span className="row" style={{ gap: 8 }}><b className="num">{money(e.tx ? Math.abs(e.tx.amount) : parts[n].amount, true)}</b>
                  <span className={"pill " + (e.status === "done" ? "open" : e.status === "missed" ? "warn" : "")}>{e.status === "done" ? "✓" : e.status === "missed" ? "!" : "•"}</span></span>
              </div>
            ))}
          </div>
        )}

        {/* every transaction, by date */}
        <div className="card">
          <div className="row" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>Transactions</h3><button className="small link" onClick={() => openAdd()}>＋ Add transaction</button></div>
          {!items && <span className="spin" />}
          {items && items.length === 0 && <div className="empty">No transactions yet.</div>}
          {items && items.map((t) => <TxRow key={t.id} t={t} categories={[cat]} onOpen={(x) => { onClose(); openTx(x); }} onConfirmed={() => { loadTx(); refresh(); }} />)}
        </div>
      </div>
      {addTx && (
        <Sheet title={`Add to ${cat.name}`} onClose={() => setAddTx(null)}>
          {allCats ? <Manual categories={allCats} preset={addTx} toast={toast} onDone={() => { setAddTx(null); loadTx(); refresh(); }} /> : <div className="empty"><span className="spin" /></div>}
        </Sheet>
      )}
    </Sheet>
  );
}

function ScheduleForm({ cat, initial, onSave, onCancel, income }) {
  const [freq, setFreq] = useState(initial?.freq || "biweekly");
  const [weekday, setWeekday] = useState(initial?.weekday ?? 5);
  const [anchor, setAnchor] = useState(initial?.anchor || todayIso());
  const [day, setDay] = useState(String(initial?.day || 1));
  const [d1, setD1] = useState(String(initial?.days?.[0] || 1));
  const [d2, setD2] = useState(String(initial?.days?.[1] || 15));
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : "");
  const preview = occurrences({ freq, weekday, anchor, day, days: [d1, d2] }, todayIso().slice(0, 7));

  function save() {
    onSave({ freq, weekday: Number(weekday), anchor: freq === "biweekly" ? anchor : undefined, day: Number(day), days: [Number(d1), Number(d2)], amount: Number(amount) || 0 });
  }
  return (
    <div className="card stack">
      <h3 style={{ margin: 0 }}>{income ? "How often is this paid?" : "How often does this come up?"}</h3>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {FREQS.map(([k, label]) => (
          <button key={k} className="chip" onClick={() => setFreq(k)} style={freq === k ? { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" } : {}}>{label}</button>
        ))}
      </div>

      {(freq === "weekly" || freq === "biweekly") && (
        <>
          <div className="small muted" style={{ fontWeight: 700 }}>What day of the week?</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {DAYS.map((d, i) => (
              <button key={d} className="chip" onClick={() => setWeekday(i)} style={Number(weekday) === i ? { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" } : {}}>{d.slice(0, 3)}</button>
            ))}
          </div>
        </>
      )}
      {freq === "biweekly" && (
        <div className="field"><label>Date of a recent or upcoming {income ? "payday" : "payment"}</label>
          <input type="date" value={anchor} onChange={(e) => { setAnchor(e.target.value); if (e.target.value) setWeekday(new Date(e.target.value + "T12:00:00").getDay()); }} />
          <span className="small muted">So we know which weeks it lands on.</span></div>
      )}
      {freq === "monthly" && (
        <div className="field"><label>Day of the month</label><input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, "").slice(0, 2))} /></div>
      )}
      {freq === "semimonthly" && (
        <div className="grid2">
          <div className="field"><label>First day</label><input inputMode="numeric" value={d1} onChange={(e) => setD1(e.target.value.replace(/\D/g, "").slice(0, 2))} /></div>
          <div className="field"><label>Second day</label><input inputMode="numeric" value={d2} onChange={(e) => setD2(e.target.value.replace(/\D/g, "").slice(0, 2))} /></div>
        </div>
      )}
      <div className="field"><label>Amount each time</label><input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></div>
      {preview.length > 0 && (
        <div className="small muted">This month: {preview.map((d) => ord(Number(d.slice(8)))).join(", ")}{Number(amount) ? ` · ${money(Number(amount) * preview.length, true)} total` : ""}</div>
      )}
      <div className="grid2">
        {onCancel ? <button className="btn ghost" onClick={onCancel}>Cancel</button> : <button className="btn ghost" onClick={() => onSave(null)}>Not regular</button>}
        <button className="btn" onClick={save}>Save</button>
      </div>
    </div>
  );
}
