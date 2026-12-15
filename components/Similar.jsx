"use client";
import { useState } from "react";
import { api, money, fmtDate, Sheet } from "./ui";

// "Change similar items too?" — every line checked to start; uncheck any to leave alone
export default function SimilarSheet({ items, categoryId, categories, onClose, onDone, toast }) {
  const [on, setOn] = useState(() => new Set(items.map((t) => t.id)));
  const [busy, setBusy] = useState(false);
  const name = (id) => categories.find((c) => c.id === id)?.name;
  const to = name(Number(categoryId)) || "this category";
  const flip = (id) => { const n = new Set(on); n.has(id) ? n.delete(id) : n.add(id); setOn(n); };
  const all = on.size === items.length;
  async function go() {
    setBusy(true);
    try { const r = await api("/api/transactions", { method: "PATCH", body: { ids: [...on], category_id: categoryId } }); toast(`${r.changed} more moved to ${to}`); onDone(); }
    catch (e) { toast(e.message); setBusy(false); }
  }
  return (
    <Sheet title="Change similar items too?" onClose={onClose}>
      <div className="stack">
        <div className="small muted">{items.length} more {items.length === 1 ? "item looks" : "items look"} like the one you just moved to <b>{to}</b>. Uncheck any you want to leave alone.</div>
        <button className="small link" style={{ textAlign: "left" }} onClick={() => setOn(all ? new Set() : new Set(items.map((t) => t.id)))}>{all ? "Uncheck all" : "Check all"}</button>
        <div className="card" style={{ padding: 0, maxHeight: "50vh", overflowY: "auto" }}>
          {items.map((t) => (
            <label key={t.id} className="row" style={{ gap: 10, padding: "10px 14px", borderTop: "1px solid var(--line)", cursor: "pointer" }}>
              <input type="checkbox" checked={on.has(t.id)} onChange={() => flip(t.id)} style={{ width: 20, height: 20, flex: "none" }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontWeight: 600 }}>{t.description}</b>
                <div className="small muted">{fmtDate(String(t.date).slice(0, 10))} · now: {name(t.category_id) || "Uncategorized"}</div>
              </span>
              <b className="num">{money(Math.abs(Number(t.amount)), true)}</b>
            </label>
          ))}
        </div>
        <button className="btn" onClick={go} disabled={busy || !on.size}>{busy ? <span className="spin" /> : `Change ${on.size} to ${to}`}</button>
        <button className="btn ghost" onClick={onClose}>Not now</button>
      </div>
    </Sheet>
  );
}
