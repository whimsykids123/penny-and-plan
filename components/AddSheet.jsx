"use client";
import { useState } from "react";
import { api, Icon, Sheet, todayIso, money } from "./ui";
import { CatOptions } from "./Activity";

export default function AddSheet({ ym, categories, initial, onClose, onDone, toast, bankInfo, history }) {
  const [mode, setMode] = useState(initial || null);
  return (
    <Sheet title={mode === "manual" ? "Add transaction" : mode === "photo" ? (history ? "Upload past statements" : "Scan or upload a statement") : mode === "bank" ? "Link a bank or card" : "Add"} onClose={onClose}>
      {!mode && (
        <div className="stack">
          <button className="option" onClick={() => setMode("manual")}><span className="oi"><Icon name="pen" /></span><span><b>Add by hand</b><span className="small muted">Cash, checks, anything else</span></span></button>
          <button className="option" onClick={() => setMode("photo")}><span className="oi"><Icon name="camera" /></span><span><b>Scan or upload a statement</b><span className="small muted">Photo or PDF — we read the lines, you confirm</span></span></button>
          <button className="option" onClick={() => setMode("bank")}><span className="oi"><Icon name="bank" /></span><span><b>Link a bank or credit card</b><span className="small muted">Transactions come in automatically</span></span></button>
        </div>
      )}
      {mode === "manual" && <Manual categories={categories} onDone={onDone} toast={toast} />}
      {mode === "photo" && <Photo ym={ym} categories={categories} onDone={onDone} toast={toast} history={history} />}
      {mode === "bank" && <Bank bankInfo={bankInfo} onDone={onDone} toast={toast} />}
    </Sheet>
  );
}

function Manual({ categories, onDone, toast }) {
  const [f, setF] = useState({ date: todayIso(), description: "", amount: "", dir: "out", category_id: "", cash: false });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  async function save() {
    if (!f.description || !f.amount) return setErr("Add a description and amount");
    try {
      const r = await api("/api/transactions", { body: { date: f.date, description: f.description, amount: (f.dir === "in" ? 1 : -1) * Number(f.amount), category_id: f.category_id || undefined, source: f.cash ? "cash" : "manual" } });
      toast(r.review ? "Added — that month is closed, so it's waiting in Review" : "Added");
      onDone();
    } catch (e) { setErr(e.message); }
  }
  return (
    <div className="stack">
      <div className="seg"><button className={f.dir === "out" ? "on" : ""} onClick={() => setF({ ...f, dir: "out" })}>Money out</button><button className={f.dir === "in" ? "on" : ""} onClick={() => setF({ ...f, dir: "in" })}>Money in</button></div>
      <div className="field"><label>Description</label><input value={f.description} onChange={set("description")} placeholder="e.g. Trader Joe's" autoFocus /></div>
      <div className="grid2">
        <div className="field"><label>Amount</label><input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") })} placeholder="0.00" /></div>
        <div className="field"><label>Date</label><input type="date" value={f.date} onChange={set("date")} /></div>
      </div>
      <div className="field"><label>Category</label><select value={f.category_id} onChange={set("category_id")}><option value="">Guess for me</option><CatOptions categories={categories} /></select></div>
      <label className="row" style={{ justifyContent: "flex-start", gap: 10 }}><input type="checkbox" checked={f.cash} onChange={set("cash")} style={{ width: 20, height: 20 }} /> Paid / received in cash</label>
      {err && <div className="error">{err}</div>}
      <button className="btn" onClick={save}>Add transaction</button>
    </div>
  );
}

// ---------- statement photo (read on the device, free) ----------
function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement("script");
    s.src = src; s.onload = res; s.onerror = () => rej(new Error("Couldn't load the reader. Check your connection."));
    document.body.appendChild(s);
  });
}

export function parseStatement(text, ym) {
  const [vy, vm] = ym.split("-").map(Number);
  const out = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s+/g, " ").trim();
    const dm = line.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\s+/);
    if (!dm) continue;
    const amts = [...line.matchAll(/(-?\(?\$?\s?\d{1,3}(?:,\d{3})*\.\d{2}\)?)(\s?CR)?/gi)];
    if (!amts.length) continue;
    const last = amts.length > 1 && /balance/i.test(text) ? amts[amts.length - 2] : amts[amts.length - 1];
    let m = Number(dm[1]), d = Number(dm[2]);
    if (m > 12) [m, d] = [d, m];
    let y = dm[3] ? Number(dm[3].length === 2 ? "20" + dm[3] : dm[3]) : vy;
    if (!dm[3] && m > vm + 1) y = vy - 1;
    const value = Number(last[1].replace(/[^\d.]/g, ""));
    let desc = line.slice(dm[0].length, last.index).replace(/^\d{1,2}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?\s+/, "").trim();
    if (!desc || !value) continue;
    const credit = /\(|-|CR/i.test(last[0]) || /payment|deposit|credit|refund|thank you|direct dep|payroll/i.test(desc);
    out.push({ include: true, date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, description: desc.slice(0, 80), amount: String(value), dir: credit ? "in" : "out", category_id: "" });
  }
  return out;
}

async function pdfText(file) {
  await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
  const lib = window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const rows = {};
    for (const it of tc.items) {
      if (!it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 3);
      (rows[y] = rows[y] || []).push({ x: it.transform[4], s: it.str.trim() });
    }
    Object.keys(rows).map(Number).sort((a, b) => b - a).forEach((y) => out.push(rows[y].sort((a, b) => a.x - b.x).map((r) => r.s).join(" ")));
  }
  return out.join("\n");
}

function Photo({ ym, categories, onDone, toast, history }) {
  const [rows, setRows] = useState(null);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  async function read(files) {
    if (!files?.length) return;
    setErr(""); setRows(null);
    try {
      setProgress("Loading reader…");
      let all = [], worker = null;
      for (const f of files) {
        if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
          setProgress("Reading PDF…");
          all = all.concat(parseStatement(await pdfText(f), ym));
          continue;
        }
        if (!worker) {
          await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
          worker = await window.Tesseract.createWorker("eng", 1, {
            logger: (m) => m.status === "recognizing text" && setProgress(`Reading… ${Math.round(m.progress * 100)}%`),
          });
        }
        const { data } = await worker.recognize(f);
        all = all.concat(parseStatement(data.text, ym));
      }
      if (worker) await worker.terminate();
      setRows(all);
      setProgress("");
      if (!all.length) setErr("We couldn't find transaction lines. Try a clearer, straight-on photo with good light.");
    } catch (e) { setErr(e.message); setProgress(""); }
  }

  const upd = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  async function save() {
    const items = rows.filter((r) => r.include && r.description && Number(r.amount)).map((r) => ({
      date: r.date, description: r.description, amount: (r.dir === "in" ? 1 : -1) * Number(r.amount), category_id: r.category_id || undefined, source: "photo",
    }));
    if (!items.length) return setErr("Nothing selected");
    setSaving(true);
    try {
      const r = await api("/api/transactions", { body: { items } });
      toast(`Added ${r.added} transaction${r.added === 1 ? "" : "s"}${r.review ? ` (${r.review} in Review)` : ""}`);
      if (history) { setRows(null); setSaving(false); setSavedCount((c) => c + r.added); return; }
      onDone();
    } catch (e) { setErr(e.message); setSaving(false); }
  }

  return (
    <div className="stack">
      {!rows && !progress && (
        <>
          {history && <div className="banner"><Icon name="sparkle" /><span className="grow">Add 1–3 months of past bank or card statements. We'll use what you actually spent to suggest your first budget.</span></div>}
          <p className="muted small" style={{ margin: 0 }}>Upload a PDF statement from your bank's website, or lay a paper statement flat in good light and take a straight-on photo. Files are read on your device.</p>
          <label className="btn"><Icon name="inbox" size={18} /> Upload PDF or photo
            <input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => read([...e.target.files])} />
          </label>
          <label className="btn secondary"><Icon name="camera" size={18} /> Take a photo
            <input type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => read([...e.target.files])} />
          </label>
        </>
      )}
      {history && savedCount > 0 && !rows && !progress && (
        <>
          <div className="banner good"><Icon name="check" /><span className="grow">{savedCount} past transactions saved. Add another month, or start your budget.</span></div>
          <button className="btn" onClick={onDone}>Done — plan my budget</button>
        </>
      )}
      {progress && <div className="banner"><span className="spin" /><span className="grow">{progress}</span></div>}
      {err && <div className="error">{err}</div>}
      {rows && rows.length > 0 && (
        <>
          <div className="banner"><Icon name="check" /><span className="grow">Found {rows.length} lines. Check each one, then save.</span></div>
          {rows.map((r, i) => (
            <div key={i} className="card stack" style={{ padding: 12, opacity: r.include ? 1 : 0.5 }}>
              <div className="row">
                <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={r.include} onChange={(e) => upd(i, "include", e.target.checked)} style={{ width: 20, height: 20 }} /> Include</label>
                <b className={"num " + (r.dir === "in" ? "good" : "")}>{r.dir === "in" ? "+" : "-"}{money(r.amount, true)}</b>
              </div>
              <input value={r.description} onChange={(e) => upd(i, "description", e.target.value)} />
              <div className="grid2">
                <input type="date" value={r.date} onChange={(e) => upd(i, "date", e.target.value)} />
                <input inputMode="decimal" value={r.amount} onChange={(e) => upd(i, "amount", e.target.value.replace(/[^\d.]/g, ""))} />
              </div>
              <div className="grid2">
                <select value={r.dir} onChange={(e) => upd(i, "dir", e.target.value)}><option value="out">Money out</option><option value="in">Money in</option></select>
                <select value={r.category_id} onChange={(e) => upd(i, "category_id", e.target.value)}><option value="">Guess for me</option><CatOptions categories={categories} /></select>
              </div>
            </div>
          ))}
          <button className="btn" onClick={save} disabled={saving}>{saving ? <span className="spin" /> : `Save ${rows.filter((r) => r.include).length} transactions`}</button>
          <label className="btn ghost">Add another statement<input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => read([...e.target.files])} /></label>
        </>
      )}
    </div>
  );
}

// ---------- bank link via Plaid ----------
export async function openPlaid({ token, receivedRedirectUri, onLinked, onError, onExit }) {
  await loadScript("https://cdn.plaid.com/link/v2/stable/link-initialize.js");
  const handler = window.Plaid.create({
    token,
    receivedRedirectUri,
    onSuccess: async (public_token, metadata) => {
      try {
        const r = await api("/api/bank/enroll", { body: { public_token, institution: metadata?.institution?.name } });
        try { localStorage.removeItem("pp_link_token"); } catch {}
        onLinked(r);
      } catch (e) { onError(e); }
    },
    onExit: () => onExit && onExit(),
  });
  handler.open();
}

function Bank({ bankInfo, onDone, toast }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function connect() {
    if (!bankInfo?.ready) return setErr("Bank linking isn't turned on for this app yet.");
    setErr(""); setBusy(true);
    try {
      const { link_token } = await api("/api/bank/link-token", { body: {} });
      try { localStorage.setItem("pp_link_token", link_token); } catch {}
      await openPlaid({
        token: link_token,
        onLinked: (r) => { toast(r.note || `Connected. Imported ${r.added} transactions.`); onDone(); },
        onError: (e) => { setErr(e.message); setBusy(false); },
        onExit: () => setBusy(false),
      });
    } catch (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <div className="stack">
      <p className="muted small" style={{ margin: 0 }}>You'll sign in to your bank in a secure window run by Plaid, the bank-connection service used by thousands of apps. Penny & Plan never sees your bank password and can only read transactions and balances.</p>
      {err && <div className="error">{err}</div>}
      <button className="btn" onClick={connect} disabled={busy}>{busy ? <span className="spin" /> : <><Icon name="bank" size={18} /> Connect a bank or card</>}</button>
    </div>
  );
}
