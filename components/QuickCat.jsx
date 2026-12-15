"use client";
import { useEffect, useState } from "react";
import { api, money, fmtDate, Icon, Sheet } from "./ui";
import { CategoryEditor } from "./Categories";

// Tap a transaction → tap the right category. Saved and remembered right away.
export default function QuickCat({ tx, categories, onClose, onDone, onMore, toast }) {
  const [find, setFind] = useState("");
  const [guess, setGuess] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [month, setMonth] = useState(null); // planned / spent for each line this month
  useEffect(() => { if (tx.ym) api(`/api/month?ym=${tx.ym}`).then((r) => setMonth(Object.fromEntries((r.categories || []).map((c) => [c.id, c])))).catch(() => {}); }, []);
  const leftOf = (c) => { const m = month?.[c.id]; if (!m || !m.planned) return null; return m.planned - m.actual; };
  const income = Number(tx.amount) > 0;

  useEffect(() => {
    if (tx.category_id && !tx.cat_auto) return;
    api("/api/guess", { body: { items: [{ description: tx.description, amount: tx.amount }] } })
      .then((r) => { const g = r.guesses[0]; if (g && String(g.category_id) !== String(tx.category_id)) setGuess(g); }).catch(() => {});
  }, []);

  async function pick(c) {
    if (busy) return;
    if (String(c.id) === String(tx.category_id) && !tx.cat_auto) return onClose();
    setBusy(true);
    try {
      const r = await api(`/api/transactions/${tx.id}`, { method: "PATCH", body: { category_id: c.id } });
      toast(`Moved to ${c.name}${r.also ? ` — plus ${r.also} more from the same place` : ""}. We'll remember.`);
      onDone();
    } catch (e) { toast(e.message); setBusy(false); }
  }

  // money in → income lines first; money out → spending lines first
  const list = categories.filter((c) => !find || c.name.toLowerCase().includes(find.toLowerCase()) || c.grp.toLowerCase().includes(find.toLowerCase()));
  const groups = [...new Set(list.map((c) => c.grp))].sort((a, b) => {
    const ia = list.some((c) => c.grp === a && (c.kind === "income") === income), ib = list.some((c) => c.grp === b && (c.kind === "income") === income);
    return ia === ib ? 0 : ia ? -1 : 1;
  });
  const current = categories.find((c) => c.id === tx.category_id);
  const guessCat = guess && categories.find((c) => c.id === guess.category_id);
  const on = { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" };

  return (
    <Sheet title="Pick a category" onClose={onClose}>
      <div className="stack">
        <div className="card flat" style={{ padding: 12 }}>
          <div className="row"><b className="tx-desc">{tx.description}</b><b className={"num " + (income ? "good" : "")}>{money(tx.amount, true)}</b></div>
          <div className="small muted">{fmtDate(tx.date)}{tx.account_name ? ` · ${tx.account_name}` : ""} · Now: {current ? current.name : "Uncategorized"}{current && tx.cat_auto ? " (our guess)" : ""}</div>
        </div>
        {guessCat && (
          <button className="option" onClick={() => pick(guessCat)} disabled={busy}>
            <span className="oi"><Icon name="sparkle" /></span>
            <span><b>{guessCat.name}</b><span className="small muted">Our best guess — tap to use it</span></span>
          </button>
        )}
        {categories.length > 10 && <input placeholder="Search categories" value={find} onChange={(e) => setFind(e.target.value)} />}
        {groups.map((g) => (
          <div key={g} className="pick-group">
            <div className="pick-head">{g}</div>
            {list.filter((c) => c.grp === g).map((c) => {
              const left = leftOf(c), inc = c.kind === "income", on = c.id === tx.category_id;
              return (
                <button key={c.id} className={"pick-row" + (on ? " on" : "")} disabled={busy} onClick={() => pick(c)}>
                  <span className="pick-name">{on && "✓ "}{c.name}</span>
                  {left !== null && <span className={"pick-left num" + (left < 0 ? " bad" : "")}>{money(Math.abs(left))} {inc ? (left > 0 ? "to come" : "received") : left < 0 ? "over" : "left"}</span>}
                </button>
              );
            })}
          </div>
        ))}
        {list.length === 0 && <div className="empty">No category by that name.</div>}
        <button className="btn ghost" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> New category</button>
        <button className="small link" style={{ alignSelf: "center" }} onClick={onMore}>Change amount, note or date — or delete</button>
      </div>
      {adding && <CategoryEditor categories={categories} onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); if (c) pick(c); }} />}
    </Sheet>
  );
}
