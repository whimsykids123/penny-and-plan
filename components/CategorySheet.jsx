"use client";
import { useEffect, useState } from "react";
import { api, money, fmtDate, Icon, Sheet, todayIso } from "./ui";
import { DAYS, FREQS, occurrences, describe, matchExpected, ord } from "@/lib/schedule";

// Tap a budget line: schedule (how often / which day), expected dates, and every transaction with its date
export default function CategorySheet({ ym, cat, status, onClose, openTx, refresh, toast, onEdit }) {
  const [items, setItems] = useState(null);
  const [sched, setSched] = useState(cat.sched || null);
  const [editing, setEditing] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [planned, setPlannedLocal] = useState(cat.planned);
  const income = cat.kind === "income";

  useEffect(() => { api(`/api/transactions?ym=${ym}&category=${cat.id}`).then((r) => setItems(r.items)); }, [ym, cat.id]);

  const dates = occurrences(sched, ym);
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

        {/* schedule */}
        {editing || (!sched && income && !dismissed && !cat.parts?.length) ? (
          <ScheduleForm cat={cat} initial={sched} onSave={saveSched} onCancel={sched || !income ? () => setEditing(false) : null} income={income} />
        ) : sched ? (
          <div className="card">
            <div className="row" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}><Icon name="bell" size={13} /> {describe(sched)}{sched.amount ? ` · ${money(sched.amount, true)}` : ""}</h3>
              <button className="small link" onClick={() => setEditing(true)}>Edit</button>
            </div>
            {expected.length === 0 && <div className="small muted">Nothing scheduled this month.</div>}
            {expected.map((e) => (
              <div key={e.date} className="row" style={{ padding: "8px 0", borderTop: "1px solid var(--line)" }}>
                <span>
                  <b style={{ fontWeight: 600 }}>{new Date(e.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</b>
                  <div className="small muted">{e.status === "done" ? `${income ? "Received" : "Paid"} ${fmtDate(e.tx.date)}` : e.status === "missed" ? "Not seen yet" : "Expected"}</div>
                </span>
                <span className="row" style={{ gap: 8 }}>
                  <b className="num">{money(e.tx ? Math.abs(e.tx.amount) : sched.amount || 0, true)}</b>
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

        {!sched && cat.parts?.length > 0 && items && (
          <div className="card">
            <h3 style={{ margin: "0 0 8px" }}><Icon name="bell" size={13} /> Planned dates</h3>
            {matchExpected(cat.parts.map((p) => p.date), items, cat.kind).map((e, n) => (
              <div key={e.date + n} className="row" style={{ padding: "8px 0", borderTop: "1px solid var(--line)" }}>
                <span><b style={{ fontWeight: 600 }}>{new Date(e.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</b>
                  <div className="small muted">{e.status === "done" ? `${income ? "Received" : "Paid"} ${fmtDate(e.tx.date)}` : e.status === "missed" ? "Not seen yet" : "Expected"}</div></span>
                <span className="row" style={{ gap: 8 }}><b className="num">{money(e.tx ? Math.abs(e.tx.amount) : cat.parts[n].amount, true)}</b>
                  <span className={"pill " + (e.status === "done" ? "open" : e.status === "missed" ? "warn" : "")}>{e.status === "done" ? "✓" : e.status === "missed" ? "!" : "•"}</span></span>
              </div>
            ))}
          </div>
        )}

        {/* every transaction, by date */}
        <div className="card">
          <h3>Transactions</h3>
          {!items && <span className="spin" />}
          {items && items.length === 0 && <div className="empty">No transactions yet.</div>}
          {items && items.map((t) => (
            <button key={t.id} className="tx" onClick={() => { onClose(); openTx(t); }}>
              <span className="tx-icon" style={{ fontSize: 12, lineHeight: 1.1, textAlign: "center" }}>{new Date(String(t.date).slice(0, 10) + "T12:00:00").toLocaleDateString("en-US", { month: "short" })}<br />{Number(String(t.date).slice(8, 10))}</span>
              <span className="tx-main"><div className="tx-desc">{t.description}</div><div className="tx-meta">{t.source === "cash" ? "Paid in cash" : t.account_name || (t.source === "photo" ? "Statement" : "Added by hand")}</div></span>
              <span className={"tx-amt num " + (t.amount > 0 ? "good" : "")}>{money(t.amount, true)}</span>
            </button>
          ))}
        </div>
      </div>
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
