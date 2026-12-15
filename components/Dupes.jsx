"use client";
import { useEffect, useState } from "react";
import { api, money, fmtDate, Icon, Sheet } from "./ui";

const src = (t) => t.source === "bank" ? (t.account_name || "Bank feed") : t.source === "photo" ? "Statement upload" : "Added by hand";

// Find the same purchase entered twice and remove the extra copies in one tap
export default function DupesSheet({ onClose, onDone, toast }) {
  const [pairs, setPairs] = useState(null);
  const [pickd, setPickd] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api("/api/dupes").then((r) => { setPairs(r.pairs); setPickd(Object.fromEntries(r.pairs.map((p) => [p.remove.id, true]))); }).catch((e) => { toast(e.message); setPairs([]); });
  }, []);
  const chosen = Object.keys(pickd).filter((k) => pickd[k]);
  async function go() {
    setBusy(true);
    try { const r = await api("/api/dupes", { body: { remove: chosen.map(Number) } }); toast(`Removed ${r.removed} duplicate${r.removed === 1 ? "" : "s"}`); onDone(); }
    catch (e) { toast(e.message); setBusy(false); }
  }
  return (
    <Sheet title="Duplicates" onClose={onClose} full>
      <div className="stack">
        {!pairs && <div className="empty"><span className="spin" /></div>}
        {pairs && pairs.length === 0 && <div className="banner good"><Icon name="check" /><span className="grow">No duplicates found. You're all clean.</span></div>}
        {pairs && pairs.length > 0 && (
          <>
            <div className="banner"><Icon name="inbox" /><span className="grow">Found {pairs.length} purchase{pairs.length === 1 ? "" : "s"} that came in twice. We keep the bank-feed copy and remove the extra. Uncheck any that are really two separate purchases.</span></div>
            <div className="row">
              <button className="small link" onClick={() => setPickd(Object.fromEntries(pairs.map((p) => [p.remove.id, true])))}>Select all</button>
              <button className="small link" onClick={() => setPickd({})}>Select none</button>
            </div>
            {pairs.map(({ keep, remove }) => (
              <label key={remove.id} className="card stack" style={{ padding: 12, gap: 6, opacity: pickd[remove.id] ? 1 : 0.55 }}>
                <div className="row">
                  <span className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!pickd[remove.id]} onChange={(e) => setPickd({ ...pickd, [remove.id]: e.target.checked })} style={{ width: 20, height: 20 }} /><b>{money(remove.amount, true)}</b></span>
                  <span className="pill warn">Remove extra</span>
                </div>
                <div className="small"><b style={{ color: "var(--good)" }}>Keep:</b> {keep.description} · {fmtDate(keep.date)} · {src(keep)}</div>
                <div className="small"><b style={{ color: "var(--bad)" }}>Remove:</b> {remove.description} · {fmtDate(remove.date)} · {src(remove)}</div>
              </label>
            ))}
            <div className="small muted">Any category or note you gave the removed copy moves to the one we keep. Closed months aren't touched.</div>
            <button className="btn" disabled={busy || !chosen.length} onClick={go}>{busy ? <span className="spin" /> : `Remove ${chosen.length} duplicate${chosen.length === 1 ? "" : "s"}`}</button>
          </>
        )}
      </div>
    </Sheet>
  );
}
