"use client";
import { useEffect, useRef, useState } from "react";
import { api, Icon, Sheet, todayIso, money } from "./ui";
import { CatSelect } from "./Categories";
import Mic from "./Mic";
import { applyClarify, findCategory, CLARIFY_EXAMPLES } from "@/lib/clarify";
import { descKey } from "@/lib/guess-core";
import { readAccount, matchAccount } from "@/lib/detect-account";

const WHY = { learned: "You picked this last time", history: "Guessed from your past entries", keyword: "Our best guess" };

export default function AddSheet({ ym, categories, initial, onClose, onDone, toast, bankInfo, history, aiOn }) {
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
      {mode === "photo" && <Photo ym={ym} categories={categories} onDone={onDone} toast={toast} history={history} aiOn={aiOn} />}
      {mode === "bank" && <Bank bankInfo={bankInfo} onDone={onDone} toast={toast} />}
    </Sheet>
  );
}

// preset: start with these filled in (used from a budget line: its category, a date and amount)
export function Manual({ categories, onDone, toast, preset }) {
  const [f, setF] = useState({ date: todayIso(), description: "", amount: "", dir: "out", category_id: "", cash: false, ...(preset || {}) });
  const [err, setErr] = useState("");
  const [guess, setGuess] = useState(null); // the app's guess, shown before saving
  const touched = useRef(!!preset?.category_id); // true once a category is picked (no guessing over it)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  // guess the category while they type, from their past entries
  useEffect(() => {
    if (touched.current) return;
    if (f.description.trim().length < 3) { setGuess(null); setF((x) => ({ ...x, category_id: "" })); return; }
    let off = false;
    const t = setTimeout(() => {
      api("/api/guess", { body: { items: [{ description: f.description, amount: (f.dir === "in" ? 1 : -1) * (Number(f.amount) || 1) }] } })
        .then((r) => { if (off || touched.current) return; const g = r.guesses[0]; setGuess(g); setF((x) => ({ ...x, category_id: g ? String(g.category_id) : "" })); })
        .catch(() => {});
    }, 350);
    return () => { off = true; clearTimeout(t); };
  }, [f.description, f.dir]);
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
      <div className="field"><label>Category</label><CatSelect value={f.category_id} onChange={(v) => { touched.current = true; setGuess(null); setF({ ...f, category_id: v }); }} categories={categories} empty="Guess for me" />
        {guess && f.category_id && <div className="small guess-hint"><Icon name="sparkle" size={14} /> {WHY[guess.why]} — change it if it's wrong and we'll remember.</div>}
      </div>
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

function Photo({ ym, categories, onDone, toast, history, aiOn }) {
  const [rows, setRows] = useState(null);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [draft, setDraft] = useState(null);      // a saved, unfinished statement
  const [saveState, setSaveState] = useState(""); // "", "saving", "saved"
  const timer = useRef(null);
  const loaded = useRef(false);
  const [accounts, setAccounts] = useState([]);
  useEffect(() => { api("/api/accounts").then((r) => setAccounts(r.accounts || [])).catch(() => {}); }, []);

  // look for an unfinished statement when this opens
  useEffect(() => {
    api("/api/draft").then((r) => { if (r.draft) setDraft(r.draft); }).catch(() => {}).finally(() => { loaded.current = true; });
  }, []);
  // save every change automatically (half a second after you stop)
  useEffect(() => {
    if (!loaded.current || rows === null) return;
    clearTimeout(timer.current);
    setSaveState("saving");
    timer.current = setTimeout(() => {
      api("/api/draft", { method: "PUT", body: { rows, history: !!history } })
        .then(() => setSaveState("saved")).catch(() => setSaveState(""));
    }, 500);
    return () => clearTimeout(timer.current);
  }, [rows]);

  async function read(files) {
    if (!files?.length) return;
    const base = draft ? draft.rows : null;
    setErr(""); setDraft(null);
    try {
      setProgress("Loading reader…");
      let all = [], worker = null;
      // each statement remembers which card/account it's from (read from the page, or asked)
      const tag = (lines, text, f) => {
        const read = readAccount(text);
        const hit = matchAccount(read, accounts);
        const batch = `${f.name}|${Date.now()}|${Math.random().toString(36).slice(2, 6)}`;
        const account_id = hit ? String(hit.id) : read.last4 ? `new:${read.bank ? read.bank + (read.credit ? " card" : " account") : read.credit ? "Card" : "Account"}|${read.last4}|${read.credit ? 1 : 0}` : "";
        return lines.map((r) => ({ ...r, batch, batchName: f.name, account_id, acctRead: !!account_id }));
      };
      for (const f of files) {
        if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
          setProgress("Reading PDF…");
          const text = await pdfText(f);
          all = all.concat(tag(parseStatement(text, ym), text, f));
          continue;
        }
        if (!worker) {
          await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
          worker = await window.Tesseract.createWorker("eng", 1, {
            logger: (m) => m.status === "recognizing text" && setProgress(`Reading… ${Math.round(m.progress * 100)}%`),
          });
        }
        const { data } = await worker.recognize(f);
        all = all.concat(tag(parseStatement(data.text, ym), data.text, f));
      }
      if (worker) await worker.terminate();
      // guess every line's category first, from past entries
      if (all.length) {
        setProgress("Guessing categories…");
        try {
          const g = await api("/api/guess", { body: { items: all.map((r) => ({ description: r.description, amount: (r.dir === "in" ? 1 : -1) * Number(r.amount) })) } });
          all = all.map((r, i) => (g.guesses[i] ? { ...r, category_id: String(g.guesses[i].category_id), guessed: g.guesses[i].why } : r));
        } catch {}
      }
      // already in the app (bank feed or an earlier upload)? flag it and leave it unchecked
      if (all.length) {
        setProgress("Checking for duplicates…");
        try {
          const signed = all.map((r) => ({ date: r.date, description: r.description, amount: (r.dir === "in" ? 1 : -1) * Number(r.amount) }));
          const upAcc = [...new Set([...(rows || base || []), ...all].map((r) => Number(r.account_id)).filter(Boolean))];
          const d = await api("/api/dupes/check", { body: { rows: signed.map((x, i) => ({ ...x, account_id: all[i].account_id })), uploadAccounts: upAcc } });
          all = all.map((r, i) => (d.matches[i] ? { ...r, include: false, dupe: d.matches[i] } : r));
          // payments between your own accounts: count them once
          all = all.map((r, i) => {
            const t = d.transfers?.[i];
            if (!t || r.dupe) return r;
            if (t.booked) return { ...r, category_id: d.transferCat ? String(d.transferCat) : r.category_id, guessed: undefined, xfer: t.in ? "in" : "counted", xferTo: t.target };
            const wasTransfer = d.transferCat && String(r.category_id) === String(d.transferCat);
            return { ...r, category_id: wasTransfer ? "" : r.category_id, guessed: wasTransfer ? undefined : r.guessed, xfer: "missing", xferTo: t.target };
          });
        } catch {}
        // the same line twice in what's being uploaded now (e.g. overlapping statements)
        const seen = new Set((rows || base || []).map((r) => `${r.date}|${r.dir}|${Number(r.amount)}|${r.description}`));
        all = all.map((r) => {
          const k = `${r.date}|${r.dir}|${Number(r.amount)}|${r.description}`;
          if (seen.has(k) && !r.dupe) return { ...r, include: false, dupe: { source: "upload", date: r.date, description: r.description } };
          seen.add(k); return r;
        });
      }
      setRows((prev) => [...(prev || base || []), ...all]);
      setProgress("");
      if (!all.length) setErr("We couldn't find transaction lines. Try a clearer, straight-on photo with good light.");
    } catch (e) { setErr(e.message); setProgress(""); }
  }

  const upd = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  // Picking a category teaches the rest of this statement: same-place lines that are blank or only guessed follow along
  const pickCat = (i, v) => {
    const key = descKey(rows[i].description);
    setRows(rows.map((r, j) => {
      if (j === i) return { ...r, category_id: v, guessed: undefined };
      if (v && key && r.dir === rows[i].dir && (!r.category_id || r.guessed) && descKey(r.description) === key) return { ...r, category_id: v, guessed: "learned" };
      return r;
    }));
  };
  async function save() {
    const picked = rows.filter((r) => r.include && r.description && Number(r.amount));
    if (!picked.length) return setErr("Nothing selected");
    if (picked.some((r) => r.batch && !r.account_id)) { setErr("Pick which card or account each statement is from (or \"Not sure\")."); document.querySelector(".acct-pick")?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    setSaving(true);
    try {
      // make any new cards/accounts first
      const made = {};
      for (const v of [...new Set(picked.map((r) => r.account_id).filter((v) => String(v).startsWith("new:")))]) {
        const [name, last4, credit] = v.slice(4).split("|");
        const a = await api("/api/accounts", { body: { name: last4 ? `${name} ••${last4}` : name, last4, credit: credit === "1" } });
        made[v] = a.id;
      }
      const acct = (v) => (made[v] || (v && v !== "none" && !String(v).startsWith("new:") ? Number(v) : undefined));
      const items = picked.map((r) => ({
        date: r.date, description: r.description, amount: (r.dir === "in" ? 1 : -1) * Number(r.amount), category_id: r.category_id || undefined, guessed: r.category_id && r.guessed ? true : undefined, source: "photo", note: r.note || undefined, account_id: acct(r.account_id),
      }));
      const r = await api("/api/transactions", { body: { items } });
      clearTimeout(timer.current);
      await api("/api/draft", { method: "DELETE" }).catch(() => {});
      setSaveState("");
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
      {draft && !rows && !progress && (
        <div className="card stack" style={{ padding: 14 }}>
          <b>Pick up where you left off?</b>
          <span className="small muted">You have an unfinished statement with {draft.rows.length} lines, saved {new Date(draft.updated_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.</span>
          <div className="grid2">
            <button className="btn ghost" onClick={async () => { if (!confirm("Throw away the unfinished statement?")) return; await api("/api/draft", { method: "DELETE" }).catch(() => {}); setDraft(null); }}>Start over</button>
            <button className="btn" onClick={() => { setRows(draft.rows); setDraft(null); }}>Continue</button>
          </div>
        </div>
      )}
      {rows && rows.length > 0 && saveState && (
        <div className="small muted" style={{ textAlign: "right" }}>{saveState === "saving" ? "Saving…" : "✓ All changes saved — you can leave and come back"}</div>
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
          {rows.some((r) => r.dupe) && (
            <div className="banner warn"><Icon name="inbox" /><span className="grow"><b>{rows.filter((r) => r.dupe).length} line{rows.filter((r) => r.dupe).length === 1 ? " is" : "s are"} already in the app</b> (from your bank feed or an earlier upload). We unchecked {rows.filter((r) => r.dupe).length === 1 ? "it" : "them"} so nothing is counted twice.</span>
              <button className="small link" onClick={() => setRows(rows.filter((r) => !r.dupe))}>Hide them</button></div>
          )}
          <AccountPick rows={rows} setRows={setRows} accounts={accounts} />
          <Clarify rows={rows} setRows={setRows} categories={categories} aiOn={aiOn} />
          {rows.map((r, i) => (
            <div key={i} className="card stack" style={{ padding: 12, opacity: r.include ? 1 : 0.5 }}>
              <div className="row">
                <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={r.include} onChange={(e) => upd(i, "include", e.target.checked)} style={{ width: 20, height: 20 }} /> Include</label>
                <b className={"num " + (r.dir === "in" ? "good" : "")}>{r.dir === "in" ? "+" : "-"}{money(r.amount, true)}</b>
              </div>
              {r.xfer && (
                <div className="small" style={{ color: r.xfer === "missing" ? "var(--accent)" : "var(--good)", fontWeight: 700 }}>
                  {r.xfer === "in" ? "↔ Payment received on this card — set to Transfers so it isn't counted as income."
                    : r.xfer === "counted" ? `↔ Payment to ${r.xferTo || "another of your accounts"} — its purchases are already in the app, so this is set to Transfers and not counted twice.`
                    : `⚠ Payment to ${r.xferTo || "a card"} whose purchases aren't in the app — so this payment IS the spending. Pick what it was for, or upload that card's statement and set this to Transfers.`}
                </div>
              )}
              {r.dupe && <div className="small" style={{ color: "var(--accent)", fontWeight: 700 }}>⚠ Possible duplicate — already in {r.dupe.source === "bank" ? `from ${r.dupe.account_name || "your bank feed"}` : r.dupe.source === "upload" ? "this upload" : "from an earlier upload"} ({fmtDateShort(r.dupe.date)}{r.dupe.description && r.dupe.description !== r.description ? ` · ${r.dupe.description}` : ""}). Check Include only if it's a separate purchase.</div>}
              <input value={r.description} onChange={(e) => upd(i, "description", e.target.value)} />
              <div className="grid2">
                <input type="date" value={r.date} onChange={(e) => upd(i, "date", e.target.value)} />
                <input inputMode="decimal" value={r.amount} onChange={(e) => upd(i, "amount", e.target.value.replace(/[^\d.]/g, ""))} />
              </div>
              <div className="grid2">
                <select value={r.dir} onChange={(e) => upd(i, "dir", e.target.value)}><option value="out">Money out</option><option value="in">Money in</option></select>
                <CatSelect value={r.category_id} onChange={(v) => pickCat(i, v)} categories={categories} empty="Guess for me" />
              </div>
              {r.guessed && r.category_id && <div className="small guess-hint"><Icon name="sparkle" size={14} /> {WHY[r.guessed] || WHY.history}</div>}
              {r.noteOpen || r.note ? (
                <input placeholder="Note (e.g. birthday gift for Sam)" value={r.note || ""} onChange={(e) => upd(i, "note", e.target.value)} />
              ) : null}
              <div className="row" style={{ justifyContent: "flex-start", gap: 16 }}>
                {!r.noteOpen && !r.note && <button className="small link" onClick={() => upd(i, "noteOpen", true)}>+ Add note</button>}
                <button className="small link" onClick={() => {
                  const half = Math.round(Number(r.amount) * 50) / 100;
                  const copy = [...rows]; copy.splice(i, 1, { ...r, amount: String(half) }, { ...r, amount: String(Math.round((Number(r.amount) - half) * 100) / 100), category_id: "" });
                  setRows(copy);
                }}>Split into two</button>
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

const fmtDateShort = (d) => new Date(String(d).slice(0, 10) + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

// ---------- which card / account each statement is from ----------
function AccountPick({ rows, setRows, accounts }) {
  const batches = [...new Map(rows.filter((r) => r.batch).map((r) => [r.batch, r])).values()];
  const [adding, setAdding] = useState(null); // batch getting a new card typed in
  const [nw, setNw] = useState({ name: "", last4: "" });
  if (!batches.length) return null;
  const setAcct = (batch, v) => setRows(rows.map((r) => (r.batch === batch ? { ...r, account_id: v, acctRead: false } : r)));
  const label = (v) => { const [n, l4] = v.slice(4).split("|"); return `${n}${l4 ? ` ••${l4}` : ""} (new)`; };
  return (
    <div className="card stack acct-pick" style={{ padding: 12, gap: 10 }}>
      <b>Which card or account?</b>
      {batches.map((b) => {
        const v = b.account_id || "";
        const missing = !v;
        return (
          <div key={b.batch} className="stack" style={{ gap: 6 }}>
            {batches.length > 1 && <span className="small muted">{b.batchName}</span>}
            <select value={v} style={missing ? { borderColor: "var(--accent)" } : {}} onChange={(e) => {
              if (e.target.value === "__new") { setAdding(b.batch); setNw({ name: "", last4: "" }); return; }
              setAcct(b.batch, e.target.value);
            }}>
              <option value="">Choose…</option>
              {accounts.map((a) => <option key={a.id} value={String(a.id)}>{a.name}{a.last4 && !a.name.includes(a.last4) ? ` ••${a.last4}` : ""}</option>)}
              {String(v).startsWith("new:") && <option value={v}>{label(v)}</option>}
              <option value="__new">＋ New card or account…</option>
              <option value="none">Not sure</option>
            </select>
            {adding === b.batch && (
              <div className="row" style={{ gap: 6 }}>
                <input style={{ flex: 1 }} placeholder="Name (e.g. Chase Freedom)" value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} />
                <input style={{ width: 80 }} inputMode="numeric" placeholder="Last 4" value={nw.last4} onChange={(e) => setNw({ ...nw, last4: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
                <button className="btn sm" disabled={!nw.name.trim()} onClick={() => { setAcct(b.batch, `new:${nw.name.trim()}|${nw.last4}|0`); setAdding(null); }}>Add</button>
              </div>
            )}
            <span className="small" style={{ color: missing ? "var(--accent)" : "var(--muted)", fontWeight: missing ? 700 : 500 }}>
              {missing ? "We couldn't tell from the statement — please pick one." : b.acctRead ? "✓ Read from the statement. Change it if it's wrong." : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------- clarify box (type or talk) ----------
function Clarify({ rows, setRows, categories, aiOn }) {
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  async function send(t) {
    const m = (t ?? text).trim();
    if (!m || busy) return;
    setText("");
    const r = applyClarify(m, rows, categories);
    if (r.msg) { setRows(r.rows); setMsgs((x) => [...x, { q: m, a: r.msg }]); return; }
    if (aiOn) {
      setBusy(true);
      try {
        const res = await api("/api/statement-clarify", { body: { text: m, rows: rows.map((x, i) => ({ i, date: x.date, description: x.description, amount: x.amount, dir: x.dir, category: categories.find((c) => String(c.id) === String(x.category_id))?.name || null })) } });
        setRows(applyAi(res.actions || [], rows, categories));
        setMsgs((x) => [...x, { q: m, a: res.reply || "Done." }]);
      } catch (e) { setMsgs((x) => [...x, { q: m, a: e.message }]); }
      setBusy(false);
      return;
    }
    setMsgs((x) => [...x, { q: m, a: `I didn't catch which line you mean. Try: "${CLARIFY_EXAMPLES[0]}" or "${CLARIFY_EXAMPLES[2]}".` }]);
  }
  return (
    <div className="card stack" style={{ padding: 12 }}>
      <div className="row"><b>Something to clarify?</b><span className="small muted">Type or talk</span></div>
      {msgs.map((m, i) => (
        <div key={i} className="stack" style={{ gap: 4 }}>
          <div className="msg user" style={{ alignSelf: "flex-end", fontSize: 14 }}>{m.q}</div>
          <div className="msg bot" style={{ alignSelf: "flex-start", fontSize: 14 }}>{m.a}</div>
        </div>
      ))}
      {msgs.length === 0 && <div className="chips">{CLARIFY_EXAMPLES.map((c) => <button key={c} className="chip" onClick={() => setText(c)}>{c}</button>)}</div>}
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder='e.g. "Amazon was gifts"' />
        <Mic onText={setText} onFinal={(t) => send(t)} size={46} />
        <button className="icon-btn primary" style={{ width: 46, height: 46, flex: "none" }} aria-label="Apply" disabled={busy}>{busy ? <span className="spin" /> : <Icon name="send" size={18} />}</button>
      </form>
    </div>
  );
}

function applyAi(actions, rows, categories) {
  let out = rows.map((r) => ({ ...r }));
  const splits = [];
  for (const a of actions) {
    const idx = (a.rows || []).filter((i) => out[i]);
    if (a.type === "category") { const c = findCategory(categories, a.category); if (c) idx.forEach((i) => (out[i].category_id = String(c.id))); }
    if (a.type === "skip") idx.forEach((i) => (out[i].include = false));
    if (a.type === "note") idx.forEach((i) => (out[i].note = a.note));
    if (a.type === "income") idx.forEach((i) => (out[i].dir = "in"));
    if (a.type === "rename") idx.forEach((i) => (out[i].description = a.name));
    if (a.type === "split" && out[a.row] && Array.isArray(a.parts)) splits.push(a);
  }
  splits.sort((x, y) => y.row - x.row).forEach((a) => {
    const r = out[a.row];
    out.splice(a.row, 1, ...a.parts.map((p) => { const c = findCategory(categories, p.category); return { ...r, amount: String(p.amount), category_id: c ? String(c.id) : "" }; }));
  });
  return out;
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
