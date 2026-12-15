"use client";
import { useState } from "react";
import { api, money, fmtDate, Icon, Sheet, monthLabel, shiftYm } from "./ui";
import { toRecords, guessMapping, budgetLines, txLines, parseCsv } from "@/lib/import-map";

function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, bad) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = () => ok(window.XLSX); s.onerror = () => bad(new Error("Couldn't load the file reader")); document.head.appendChild(s); });
}
const gridOf = (X, wb) => X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });

const FIELDS = {
  budget: [["group", "Main category (group)"], ["category", "Category / budget item"], ["planned", "Planned amount"], ["month", "Month (if the file has several)"]],
  transactions: [["date", "Date"], ["description", "Description / merchant"], ["amount", "Amount"], ["outflow", "…or money out"], ["inflow", "…and money in"], ["group", "Main category (group)"], ["category", "Category / budget item"]],
};

// Bring in a past budget or past transactions from EveryDollar, YNAB or any spreadsheet
export default function ImportSheet({ ym, categories, onClose, onDone, toast }) {
  const [file, setFile] = useState(null); // { name, headers, records }
  const [map, setMap] = useState(null);
  const [link, setLink] = useState("");
  const [target, setTarget] = useState(ym);
  const [fileMonth, setFileMonth] = useState("");
  const [flip, setFlip] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  function take(name, grid) {
    const { headers, records } = toRecords(grid);
    if (!records.length) throw new Error("We couldn't find any rows in that file.");
    const m = guessMapping(headers);
    setFile({ name, headers, records }); setMap(m);
    if (m.type === "transactions") {
      const ls = txLines(records, m, false), out = ls.filter((l) => l.amount > 0).length;
      setFlip(ls.length > 0 && out / ls.length > 0.7 && !m.inflow); // most files show spending as positive
    }
    if (m.month) setFileMonth(String(records[0][m.month]).trim());
  }
  async function readFile(f) {
    setErr(""); setBusy("Reading…");
    try {
      if (/\.(csv|tsv|txt)$/i.test(f.name) || /csv|text/.test(f.type)) take(f.name, parseCsv(await f.text()));
      else { const X = await loadXlsx(); take(f.name, gridOf(X, X.read(await f.arrayBuffer(), { cellDates: false }))); }
    } catch (e) { setErr(e.message); }
    setBusy("");
  }
  async function readLink() {
    setErr(""); setBusy("Opening sheet…");
    try { const { text } = await api("/api/import/sheet", { body: { url: link.trim() } }); take("Google Sheet", parseCsv(text)); } catch (e) { setErr(e.message); }
    setBusy("");
  }

  const isBudget = map?.type === "budget";
  const lines = !map ? [] : isBudget ? budgetLines(file.records, map, map.month ? fileMonth : "") : txLines(file.records, map, flip);
  const newCats = !map ? [] : [...new Set(lines.map((l) => (isBudget ? l.name : l.category)).filter(Boolean))].filter((n) => !categories.some((c) => c.name.toLowerCase() === n.toLowerCase()));
  const fileMonths = map?.month ? [...new Set(file.records.map((r) => String(r[map.month]).trim()).filter(Boolean))] : [];

  async function go() {
    setErr(""); setBusy("Bringing it in…");
    try {
      if (isBudget) {
        const r = await api("/api/import/budget", { body: { ym: target, lines } });
        window.dispatchEvent(new Event("pp:cats"));
        toast(`${r.filled} amounts brought in${r.made ? `, ${r.made} new categories` : ""}${r.where === "start" ? ` — they're filled in on the Start ${monthLabel(target).name} screen` : ""}`);
      } else {
        // categories first (match by name, make the missing ones), then the transactions
        const all = [...categories];
        for (const l of lines) {
          if (!l.category || all.some((c) => c.name.toLowerCase() === l.category.toLowerCase())) continue;
          all.push(await api("/api/categories", { body: { name: l.category, grp: l.group || (l.amount > 0 ? "Income" : "Everyday"), kind: l.amount > 0 ? "income" : "expense" } }));
        }
        const id = (n) => all.find((c) => c.name.toLowerCase() === String(n).toLowerCase())?.id;
        let added = 0, review = 0;
        for (let i = 0; i < lines.length; i += 200) {
          const chunk = lines.slice(i, i + 200).map((l) => ({ date: l.date, description: l.description, amount: l.amount, category_id: l.category ? id(l.category) : undefined, source: "import" }));
          setBusy(`Saving ${Math.min(i + 200, lines.length)} of ${lines.length}…`);
          const r = await api("/api/transactions", { body: { items: chunk } }); added += r.added; review += r.review;
        }
        window.dispatchEvent(new Event("pp:cats"));
        toast(`Brought in ${added} transactions${review ? ` (${review} from closed months are in Review)` : ""}`);
      }
      onDone();
    } catch (e) { setErr(e.message); setBusy(""); }
  }

  const sel = (k) => (
    <select value={map[k] || ""} onChange={(e) => setMap({ ...map, [k]: e.target.value })}>
      <option value="">—</option>
      {file.headers.map((h) => <option key={h} value={h}>{h}</option>)}
    </select>
  );
  const months = [-3, -2, -1, 0, 1].map((n) => shiftYm(ym, n));

  return (
    <Sheet title="Bring in a past budget" onClose={onClose} full>
      <div className="stack">
        {!file && (
          <>
            <div className="card stack" style={{ padding: 14, gap: 8 }}>
              <b>From EveryDollar</b>
              <ol className="small muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
                <li>On <b>EveryDollar.com</b> (needs Premium), open the month you want.</li>
                <li>Scroll to the bottom → <b>Download CSV</b>.</li>
                <li>Pick <b>This month's budget</b> for your planned amounts, or <b>Transactions tracked</b> for what you spent.</li>
                <li>Upload that file below. Do one month at a time.</li>
              </ol>
              <div className="small muted">EveryDollar doesn't let other apps link to it, so a file is the way in. On the free plan, use a spreadsheet you keep or type it on the Start screen.</div>
            </div>
            <label className="btn"><Icon name="inbox" size={18} /> Upload CSV or Excel file
              <input type="file" accept=".csv,.xlsx,.xls,.tsv,text/csv" hidden onChange={(e) => e.target.files[0] && readFile(e.target.files[0])} />
            </label>
            <div className="small muted" style={{ textAlign: "center" }}>Also works for YNAB, Monarch, or your own spreadsheet.</div>
            <div className="card stack" style={{ padding: 14, gap: 8 }}>
              <b>Or link a Google Sheet</b>
              <input placeholder="https://docs.google.com/spreadsheets/…" value={link} onChange={(e) => setLink(e.target.value)} />
              <button className="btn secondary" disabled={!link.trim() || !!busy} onClick={readLink}>Open sheet</button>
              <div className="small muted">Share it first: Share → General access → "Anyone with the link".</div>
            </div>
          </>
        )}
        {busy && <div className="banner"><span className="spin" /><span className="grow">{busy}</span></div>}
        {err && <div className="error">{err}</div>}

        {file && map && !busy && (
          <>
            <div className="banner"><Icon name="check" /><span className="grow">Read {file.records.length} rows from {file.name}.</span><button className="small link" onClick={() => { setFile(null); setMap(null); }}>Pick another</button></div>
            <div className="seg">
              <button className={isBudget ? "on" : ""} onClick={() => setMap({ ...map, type: "budget", planned: map.planned || map.amount })}>Budget amounts</button>
              <button className={!isBudget ? "on" : ""} onClick={() => setMap({ ...map, type: "transactions" })}>Transactions</button>
            </div>
            <details className="card" style={{ padding: 12 }}>
              <summary className="small" style={{ fontWeight: 700 }}>Columns we matched (tap to change)</summary>
              <div className="stack" style={{ marginTop: 8, gap: 6 }}>
                {FIELDS[map.type].map(([k, l]) => <div key={k} className="row" style={{ gap: 8 }}><span className="small" style={{ flex: 1 }}>{l}</span><span style={{ width: 170 }}>{sel(k)}</span></div>)}
              </div>
            </details>

            {isBudget ? (
              <>
                {fileMonths.length > 1 && (
                  <div className="field"><label>Which month in the file?</label>
                    <select value={fileMonth} onChange={(e) => setFileMonth(e.target.value)}>{fileMonths.map((m) => <option key={m}>{m}</option>)}</select></div>
                )}
                <div className="field"><label>Put these amounts in</label>
                  <select value={target} onChange={(e) => setTarget(e.target.value)}>{months.map((m) => <option key={m} value={m}>{monthLabel(m).name} {monthLabel(m).year}</option>)}</select></div>
                <div className="card">
                  {[...new Set(lines.map((l) => l.grp))].map((g) => (
                    <div key={g}>
                      <div className="small muted" style={{ fontWeight: 700, marginTop: 6 }}>{g}</div>
                      {lines.filter((l) => l.grp === g).map((l) => (
                        <div key={l.name} className="row" style={{ padding: "4px 0" }}><span>{l.name}{newCats.includes(l.name) && <span className="tag" style={{ marginLeft: 6 }}>new</span>}</span><b className={"num " + (l.kind === "income" ? "good" : "")}>{money(l.planned, true)}</b></div>
                      ))}
                    </div>
                  ))}
                  {lines.length === 0 && <div className="empty">No amounts found. Check the columns above.</div>}
                </div>
              </>
            ) : (
              <>
                <label className="row" style={{ justifyContent: "flex-start", gap: 10 }}><input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} style={{ width: 20, height: 20 }} /> Spending shows as positive numbers in my file</label>
                <div className="card">
                  {lines.slice(0, 25).map((l, i) => (
                    <div key={i} className="tx"><span className="tx-main"><div className="tx-desc">{l.description}</div><div className="tx-meta">{fmtDate(l.date)}{l.category ? ` · ${l.category}` : ""}{l.category && newCats.includes(l.category) ? " (new)" : ""}</div></span><span className={"tx-amt num " + (l.amount > 0 ? "good" : "")}>{money(l.amount, true)}</span></div>
                  ))}
                  {lines.length > 25 && <div className="small muted" style={{ paddingTop: 8 }}>…and {lines.length - 25} more</div>}
                  {lines.length === 0 && <div className="empty">No transactions found. Check the columns above.</div>}
                </div>
                <div className="small muted">Anything that's already in the app (from your bank or a statement) will show up under "Counted twice?" so you can remove the extra.</div>
              </>
            )}
            {newCats.length > 0 && <div className="small muted">We'll add {newCats.length} new categor{newCats.length === 1 ? "y" : "ies"} you don't have yet.</div>}
            <button className="btn" disabled={!lines.length} onClick={go}>{isBudget ? `Bring in ${lines.length} amounts` : `Bring in ${lines.length} transactions`}</button>
          </>
        )}
      </div>
    </Sheet>
  );
}
