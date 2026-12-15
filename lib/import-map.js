// Turn a spreadsheet from another budget app (EveryDollar, YNAB, a home-made sheet) into budget lines or transactions.
export const num = (v) => {
  if (typeof v === "number") return v;
  let s = String(v ?? "").trim(); if (!s) return NaN;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s.replace(/[$\s]/g, "")) || /\bCR\b/i.test(s);
  s = s.replace(/[^\d.]/g, "");
  const n = parseFloat(s); return isNaN(n) ? NaN : neg ? -n : n;
};
const find = (headers, ...pats) => { for (const p of pats) { const h = headers.find((x) => p.test(x)); if (h) return h; } return ""; };

// pick the header row (the first row with 2+ words in it) and turn the rest into objects
export function toRecords(grid) {
  const hi = grid.findIndex((r) => r.filter((c) => /[a-z]/i.test(String(c ?? ""))).length >= 2);
  if (hi < 0) return { headers: [], records: [] };
  const headers = grid[hi].map((h, i) => String(h ?? "").trim() || `Column ${i + 1}`);
  const records = grid.slice(hi + 1).filter((r) => r.some((c) => String(c ?? "").trim())).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
  return { headers, records };
}

export function guessMapping(headers) {
  const m = {
    date: find(headers, /^date$/i, /date/i),
    description: find(headers, /merchant|payee|description|^name$|memo|details/i),
    amount: find(headers, /^amount$/i, /amount/i, /^total$/i),
    outflow: find(headers, /outflow|debit|withdraw/i),
    inflow: find(headers, /inflow|credit|deposit/i),
    group: find(headers, /budget group|category group|^group$|group/i),
    category: find(headers, /budget item|^category$|category|item|line/i),
    planned: find(headers, /planned|budgeted|^budget$|assigned|plan/i),
    month: find(headers, /^month$/i),
  };
  if (m.category === m.group) m.category = find(headers.filter((h) => h !== m.group), /item|category|name/i);
  // a file with dates is transactions; without, it's a budget
  m.type = m.date && (m.amount || m.outflow || m.inflow) ? "transactions" : "budget";
  if (m.type === "budget" && !m.planned) m.planned = m.amount;
  return m;
}

const INCOME = /income|paycheck|salary|wages|payroll|bonus|side hustle/i;
export function budgetLines(records, m, month) {
  const out = new Map();
  for (const r of records) {
    if (month && m.month && String(r[m.month]).trim() !== month) continue;
    const name = String(r[m.category] ?? "").trim(); if (!name || /^total/i.test(name)) continue;
    const grp = String(r[m.group] ?? "").trim() || "Everyday";
    const planned = Math.abs(num(r[m.planned]));
    if (isNaN(planned)) continue;
    const key = `${grp}|${name}`.toLowerCase();
    const prev = out.get(key);
    out.set(key, { grp, name, planned: (prev?.planned || 0) + planned, kind: INCOME.test(grp) || INCOME.test(name) ? "income" : "expense" });
  }
  return [...out.values()];
}

export function txLines(records, m, flip) {
  const out = [];
  for (const r of records) {
    const date = toIso(r[m.date]); if (!date) continue;
    let amt = m.amount ? num(r[m.amount]) : (num(r[m.inflow]) || 0) - (num(r[m.outflow]) || 0);
    if (isNaN(amt) || !amt) continue;
    if (flip) amt = -amt;
    out.push({ date, description: String(r[m.description] ?? "").trim().slice(0, 200) || "Imported", amount: Math.round(amt * 100) / 100,
      group: String(r[m.group] ?? "").trim(), category: String(r[m.category] ?? "").trim() });
  }
  return out;
}

export function toIso(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return d.toISOString().slice(0, 10); } // Excel date
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/); if (m) { const y = m[3].length === 2 ? "20" + m[3] : m[3]; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
  const d = new Date(s); return isNaN(d) ? null : d.toISOString().slice(0, 10);
}

// CSV / TSV → rows of cells (handles quotes, commas inside quotes, and line breaks inside quotes)
export function parseCsv(text) {
  const t = String(text || "").replace(/^\uFEFF/, "");
  const first = t.split("\n")[0] || "";
  const sep = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? "\t" : ",";
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows;
}
