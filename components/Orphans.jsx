"use client";
import { useState } from "react";
import { api, money, fmtDate, Sheet } from "./ui";
import { CatSelect } from "./Categories";
import { nameMatch } from "@/lib/guess-core";

// After an account is turned off: transfers to/from it that weren't counted (both sides used to be in the app).
// Checked ones get counted in the category picked; unchecked ones stay as transfers.
export default function OrphanSheet({ items, account, categories, onClose, onDone, toast }) {
  const [on, setOn] = useState(() => new Set(items.map((t) => t.id)));
  const outs = items.filter((t) => t.amount < 0), ins = items.filter((t) => t.amount > 0);
  const guess = (dir) => { const c = nameMatch(account, categories.filter((c) => c.kind === (dir < 0 ? "expense" : "income")), dir); return c ? String(c.id) : ""; };
  const [outCat, setOutCat] = useState(() => guess(-1));
  const [inCat, setInCat] = useState(() => guess(1));
  const [busy, setBusy] = useState(false);
  const flip = (id) => { const n = new Set(on); n.has(id) ? n.delete(id) : n.add(id); setOn(n); };
  const pickedOut = outs.filter((t) => on.has(t.id)), pickedIn = ins.filter((t) => on.has(t.id));
  async function go() {
    if (pickedOut.length && !outCat) return toast("Pick a category for money going out");
    if (pickedIn.length && !inCat) return toast("Pick a category for money coming in");
    setBusy(true);
    const fixes = [];
    if (pickedOut.length) fixes.push({ ids: pickedOut.map((t) => t.id), category_id: Number(outCat) });
    if (pickedIn.length) fixes.push({ ids: pickedIn.map((t) => t.id), category_id: Number(inCat) });
    const left = items.filter((t) => !on.has(t.id)).map((t) => t.id);
    if (left.length) fixes.push({ ids: left, ok: true });
    try { const r = await api("/api/transfers", { body: { fixes } }); toast(`${pickedOut.length + pickedIn.length} now counted`); onDone(); }
    catch (e) { toast(e.message); setBusy(false); }
  }
  const Row = (t) => (
    <label key={t.id} className="row" style={{ gap: 10, padding: "10px 14px", borderTop: "1px solid var(--line)", cursor: "pointer" }}>
      <input type="checkbox" checked={on.has(t.id)} onChange={() => flip(t.id)} style={{ width: 20, height: 20, flex: "none" }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontWeight: 600 }}>{t.description}</b>
        <div className="small muted">{fmtDate(t.date)} · {t.account_name}{t.cat_kind === "transfer" ? " · not counted now" : ""}</div>
      </span>
      <b className="num" style={{ color: t.amount > 0 ? "var(--good)" : undefined }}>{t.amount > 0 ? "+" : "−"}{money(Math.abs(t.amount), true)}</b>
    </label>
  );
  return (
    <Sheet title={`Transfers with ${account}`} onClose={onClose}>
      <div className="stack">
        <div className="small muted">These moved money between {account} and your other accounts. They weren't counted because both sides were in the app. Now that {account} is off, checked ones will count. Uncheck any that should stay as transfers.</div>
        {outs.length > 0 && <>
          <div className="field"><label>Money going to {account} counts as</label>
            <CatSelect value={outCat} onChange={setOutCat} categories={categories} filter={(c) => c.kind === "expense"} empty="Choose category…" /></div>
          <div className="card" style={{ padding: 0, maxHeight: "34vh", overflowY: "auto" }}>{outs.map(Row)}</div>
        </>}
        {ins.length > 0 && <>
          <div className="field"><label>Money coming from {account} counts as</label>
            <CatSelect value={inCat} onChange={setInCat} categories={categories} filter={(c) => c.kind === "income"} empty="Choose category…" /></div>
          <div className="card" style={{ padding: 0, maxHeight: "34vh", overflowY: "auto" }}>{ins.map(Row)}</div>
        </>}
        <button className="btn" onClick={go} disabled={busy}>{busy ? <span className="spin" /> : on.size ? `Count ${on.size} ${on.size === 1 ? "item" : "items"}` : "Keep them all as transfers"}</button>
        <button className="btn ghost" onClick={onClose}>Decide later</button>
      </div>
    </Sheet>
  );
}
