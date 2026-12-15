"use client";
import { useEffect, useState } from "react";
import { api, money, fmtDate, Icon, Sheet } from "./ui";
import { CatSelect } from "./Categories";

const src = (t) => t.source === "bank" ? (t.account_name || "Bank feed") : t.source === "photo" ? "Statement upload" : "Added by hand";

// Find the same purchase entered twice and remove the extra copies in one tap
export default function DupesSheet({ onClose, onDone, toast, categories = [] }) {
  const [xfers, setXfers] = useState(null);
  const [spend, setSpend] = useState({}); // issue index → category picked
  const loadX = () => api("/api/transfers").then((r) => setXfers(r.issues)).catch(() => setXfers([]));
  useEffect(() => { loadX(); }, []);
  const [pairs, setPairs] = useState(null);
  const [pickd, setPickd] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api("/api/dupes").then((r) => { setPairs(r.pairs); setPickd(Object.fromEntries(r.pairs.map((p) => [p.remove.id, true]))); }).catch((e) => { toast(e.message); setPairs([]); });
  }, []);
  async function fix(fixes, msg) {
    try { await api("/api/transfers", { body: { fixes } }); toast(msg); loadX(); window.dispatchEvent(new Event("pp:cats")); } catch (e) { toast(e.message); }
  }
  const chosen = Object.keys(pickd).filter((k) => pickd[k]);
  async function go() {
    setBusy(true);
    try { const r = await api("/api/dupes", { body: { remove: chosen.map(Number) } }); toast(`Removed ${r.removed} duplicate${r.removed === 1 ? "" : "s"}`); onDone(); }
    catch (e) { toast(e.message); setBusy(false); }
  }
  return (
    <Sheet title="Counted twice?" onClose={onClose} full>
      <div className="stack">
        {!pairs && <div className="empty"><span className="spin" /></div>}
        {pairs && xfers && pairs.length === 0 && xfers.length === 0 && <div className="banner good"><Icon name="check" /><span className="grow">Nothing counted twice or left out. You're all clean.</span></div>}
        {xfers && xfers.length > 0 && (
          <div className="stack">
            <h3 style={{ margin: "4px 0 0" }}>Transfers between your accounts</h3>
            <div className="small muted">Money moved between your own accounts should count once: either the card's purchases, or the payment — never both.</div>
            {xfers.map((x, n) => {
              const t = x.tx || x.out;
              return (
                <div key={n} className="card stack" style={{ padding: 12, gap: 6 }}>
                  <div className="row"><b className="tx-desc">{t.description}</b><b className="num">{money(t.amount, true)}</b></div>
                  <div className="small muted">{fmtDate(t.date)}{t.account_name ? ` · ${t.account_name}` : ""}{x.kind === "pair" ? ` ↔ ${x.in.description} · ${x.in.account_name || ""}` : ""}</div>
                  <div className="small" style={{ fontWeight: 600, color: x.kind === "missing" ? "var(--accent)" : "var(--ink)" }}>{x.text}</div>
                  {x.fix === "transfer" ? (
                    <div className="grid2">
                      <button className="btn sm ghost" onClick={() => fix([{ ids: x.ids, ok: true }], "Left as is")}>Leave it</button>
                      <button className="btn sm" onClick={() => fix([{ ids: x.ids, to: "transfer" }], "Set to Transfers — counted once")}>Don't count {x.kind === "pair" ? "them" : "it"}</button>
                    </div>
                  ) : (
                    <>
                      <CatSelect value={spend[n] || ""} onChange={(v) => setSpend({ ...spend, [n]: v })} categories={categories.filter((c) => c.kind === "expense")} empty="What was it for? (e.g. Shopping)" />
                      <div className="grid2">
                        <button className="btn sm ghost" onClick={() => fix([{ ids: x.ids, ok: true }], "OK — add that card's purchases so they count")}>I'll add the card</button>
                        <button className="btn sm" disabled={!spend[n]} onClick={() => fix([{ ids: x.ids, category_id: Number(spend[n]) }], "Counted as spending")}>Count as spending</button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
            {xfers.filter((x) => x.fix === "transfer").length > 1 && <button className="btn" onClick={() => fix(xfers.filter((x) => x.fix === "transfer").map((x) => ({ ids: x.ids, to: "transfer" })), "All set to Transfers")}>Don't count any of these ({xfers.filter((x) => x.fix === "transfer").length})</button>}
          </div>
        )}
        {pairs && pairs.length > 0 && <h3 style={{ margin: "8px 0 0" }}>Same purchase entered twice</h3>}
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
