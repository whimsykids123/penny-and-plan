import { q, one } from "./db";
import { loadGuesser, learnCategory } from "@/lib/guess";
import { HttpError } from "./auth";
import { occurrences } from "./schedule";

export const DEFAULT_CATEGORIES = [
  { name: "Paycheck", grp: "Income", kind: "income" },
  { name: "Other Income", grp: "Income", kind: "income" },
  { name: "Rent / Mortgage", grp: "Home" },
  { name: "Utilities", grp: "Home" },
  { name: "Phone & Internet", grp: "Home" },
  { name: "Groceries", grp: "Food" },
  { name: "Dining Out", grp: "Food" },
  { name: "Gas", grp: "Transportation" },
  { name: "Car Payment", grp: "Transportation" },
  { name: "Car Insurance", grp: "Transportation" },
  { name: "Clothing", grp: "Personal" },
  { name: "Health", grp: "Personal" },
  { name: "Fun Money", grp: "Personal" },
  { name: "Giving", grp: "Giving & Saving" },
  { name: "Savings", grp: "Giving & Saving" },
];

// A budget month can start on any day (1-28). Dates before that day belong to the previous month.
export const ymOf = (d, start = 1) => {
  const s = String(d).slice(0, 10);
  if (!start || start <= 1) return s.slice(0, 7);
  const [y, m, day] = s.split("-").map(Number);
  return day >= start ? s.slice(0, 7) : shiftYm(s.slice(0, 7), -1);
};
export function currentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export function shiftYm(ym, n) {
  let [y, m] = ym.split("-").map(Number);
  m += n;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return `${y}-${String(m).padStart(2, "0")}`;
}
const num = (v) => Number(v || 0);
const round5 = (v) => Math.round(v / 5) * 5;

export async function categories(hh) {
  return q(`SELECT id, name, grp, kind, sort, grp_sort, sched FROM categories WHERE household_id=$1 AND NOT archived ORDER BY kind DESC, grp_sort, grp, sort, id`, [hh]);
}

export async function actualsFor(hh, ym) {
  const rows = await q(
    `SELECT t.category_id, c.kind, SUM(t.amount) AS total FROM transactions t
     LEFT JOIN categories c ON c.id=t.category_id
     WHERE t.household_id=$1 AND t.ym=$2 AND NOT t.needs_review GROUP BY t.category_id, c.kind`,
    [hh, ym]
  );
  const map = {};
  for (const r of rows) {
    if (r.category_id == null) continue;
    if (r.kind === "transfer") continue;
    map[r.category_id] = r.kind === "income" ? num(r.total) : -num(r.total);
  }
  return map;
}

export async function monthView(hh, ym) {
  await settleLate(hh);
  const month = await one(`SELECT * FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  const cats = await categories(hh);
  const planned = {}, parts = {};
  if (month) {
    for (const b of await q(`SELECT category_id, planned, parts FROM budgets WHERE month_id=$1`, [month.id])) { planned[b.category_id] = num(b.planned); if (b.parts) parts[b.category_id] = b.parts; }
  }
  const actual = await actualsFor(hh, ym);
  const cash = {};
  for (const r of await q(`SELECT category_id, SUM(amount) AS total FROM transactions WHERE household_id=$1 AND ym=$2 AND source='cash' AND NOT needs_review AND category_id IS NOT NULL GROUP BY category_id`, [hh, ym])) cash[r.category_id] = Math.abs(num(r.total));
  const list = cats.map((c) => ({ ...c, planned: planned[c.id] || 0, actual: actual[c.id] || 0, cash: cash[c.id] || 0, parts: parts[c.id] || null }));
  const inc = list.filter((c) => c.kind === "income");
  const exp = list.filter((c) => c.kind === "expense");
  const sum = (a, k) => a.reduce((s, c) => s + c[k], 0);
  const uncategorized = await one(
    `SELECT COUNT(*)::int AS n FROM transactions WHERE household_id=$1 AND ym=$2 AND category_id IS NULL AND NOT needs_review`, [hh, ym]);
  const latestOpen = await one(`SELECT ym FROM months WHERE household_id=$1 AND status='open' ORDER BY ym DESC LIMIT 1`, [hh]);
  return {
    ym,
    month: month ? { status: month.status, started_at: month.started_at, closed_at: month.closed_at, summary: month.summary } : null,
    categories: list,
    totals: {
      incomePlanned: sum(inc, "planned"), incomeActual: sum(inc, "actual"),
      expensePlanned: sum(exp, "planned"), expenseActual: sum(exp, "actual"),
      leftToBudget: sum(inc, "planned") - sum(exp, "planned"),
      leftToSpend: sum(exp, "planned") - sum(exp, "actual"),
    },
    uncategorized: uncategorized.n,
    latestOpen: latestOpen?.ym || null,
  };
}

const monthsBetween = (a, b) => { const [ay, am] = a.split("-").map(Number), [by, bm] = b.split("-").map(Number); return (by - ay) * 12 + (bm - am); };
function shiftDate(d, k) {
  const [y, m, day] = String(d).slice(0, 10).split("-").map(Number);
  const t = new Date(y, m - 1 + k, 1, 12), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(day, last));
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}
// Same dates as last time, moved into this month; the total split the same way the real amounts were
function splitByDates(list, total, k) {
  const sum = list.reduce((s, t) => s + Math.abs(num(t.amount)), 0) || 1;
  let left = Math.round(total * 100);
  return list.map((t, i) => {
    const cents = i === list.length - 1 ? left : Math.round((Math.abs(num(t.amount)) / sum) * total * 100);
    left -= cents;
    return { date: shiftDate(t.date, k), amount: cents / 100 };
  });
}

export async function suggestions(hh, ym) {
  const cats = await categories(hh);
  const prior = [1, 2, 3].map((n) => shiftYm(ym, -n));
  const hist = await q(
    `SELECT t.category_id, t.ym, c.kind, SUM(t.amount) AS total FROM transactions t JOIN categories c ON c.id=t.category_id
     WHERE t.household_id=$1 AND t.ym = ANY($2) AND NOT t.needs_review GROUP BY t.category_id, t.ym, c.kind`,
    [hh, prior]
  );
  const monthsWithData = new Set(hist.map((h) => h.ym));
  const txs = await q(`SELECT category_id, ym, date, amount FROM transactions WHERE household_id=$1 AND ym = ANY($2) AND NOT needs_review AND category_id IS NOT NULL ORDER BY date`, [hh, prior]);
  const lastMonth = await one(`SELECT id FROM months WHERE household_id=$1 AND ym<$2 ORDER BY ym DESC LIMIT 1`, [hh, ym]);
  const lastPlanned = {};
  if (lastMonth) for (const b of await q(`SELECT category_id, planned FROM budgets WHERE month_id=$1`, [lastMonth.id])) lastPlanned[b.category_id] = num(b.planned);
  return cats.filter((c) => c.kind !== "transfer").map((c) => {
    const rows = hist.filter((h) => h.category_id === c.id);
    const total = rows.reduce((s, r) => s + (c.kind === "income" ? num(r.total) : -num(r.total)), 0);
    const avg = monthsWithData.size ? total / monthsWithData.size : 0;
    let suggested = avg > 0 ? round5(avg) : (lastPlanned[c.id] || 0);
    let basis = avg > 0 ? `avg of last ${monthsWithData.size} mo.` : lastPlanned[c.id] ? "last month's plan" : "no history";
    let parts = null;
    if (c.sched && Number(c.sched.amount) > 0) {
      const dates = occurrences(c.sched, ym);
      suggested = Math.round(Number(c.sched.amount) * dates.length * 100) / 100;
      basis = `${dates.length} × $${Number(c.sched.amount).toLocaleString()} this month`;
      parts = dates.map((date) => ({ date, amount: Number(c.sched.amount) }));
    } else if (suggested > 0) {
      // a few payments a month (paychecks, rent, bills)? break the estimate out by date, from the latest month that had them
      const recent = prior.find((p) => txs.some((t) => t.category_id === c.id && t.ym === p));
      const list = recent ? txs.filter((t) => t.category_id === c.id && t.ym === recent && (c.kind === "income" ? t.amount > 0 : t.amount < 0)) : [];
      if (list.length >= 1 && list.length <= 4) parts = splitByDates(list, suggested, monthsBetween(recent, ym));
    }
    return { ...c, suggested, basis, parts, lastPlanned: lastPlanned[c.id] || 0 };
  });
}

export async function startMonth(hh, ym, amounts, parts = {}, repeats = {}) {
  const existing = await one(`SELECT id FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  if (existing) throw new HttpError(400, "That month is already started");
  const m = await one(`INSERT INTO months (household_id, ym) VALUES ($1,$2) RETURNING id`, [hh, ym]);
  await q(`DELETE FROM start_drafts WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  for (const [cid, r] of Object.entries(repeats || {})) {
    if (r && r.freq === "none") { await q(`UPDATE categories SET sched=NULL WHERE id=$1 AND household_id=$2 AND sched->>'freq' IN ('weekly','biweekly')`, [Number(cid), hh]); continue; } // repeat was undone
    if (!r || !["weekly", "biweekly"].includes(r.freq)) continue;
    const sched = { freq: r.freq, weekday: Number(r.weekday) || 0, anchor: r.freq === "biweekly" && r.anchor ? String(r.anchor).slice(0, 10) : undefined, amount: Number(r.amount) || 0 };
    await q(`UPDATE categories SET sched=$1 WHERE id=$2 AND household_id=$3`, [sched, Number(cid), hh]);
  }
  for (const [cid, amt] of Object.entries(amounts || {})) {
    const pc = Array.isArray(parts?.[cid]) ? parts[cid].filter((p) => p && p.date && Number(p.amount)).map((p) => ({ date: String(p.date).slice(0, 10), amount: Math.round(Number(p.amount) * 100) / 100 })).sort((a, b) => (a.date < b.date ? -1 : 1)) : [];
    await q(`INSERT INTO budgets (month_id, category_id, planned, parts) SELECT $1, id, $3, $5 FROM categories WHERE id=$2 AND household_id=$4`,
      [m.id, Number(cid), Number(amt) || 0, hh, pc.length ? JSON.stringify(pc) : null]);
  }
  // pull any transactions dated in this month that were waiting for review because the month didn't exist
  return monthView(hh, ym);
}

export async function closeMonth(hh, ym) {
  const month = await one(`SELECT * FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  if (!month) throw new HttpError(400, "That month hasn't been started");
  if (month.status === "closed") throw new HttpError(400, "That month is already closed");
  const view = await monthView(hh, ym);
  if (view.uncategorized > 0) throw new HttpError(400, `Categorize all transactions first (${view.uncategorized} left)`);
  const summary = {
    totals: view.totals,
    categories: view.categories.map((c) => ({ id: c.id, name: c.name, grp: c.grp, kind: c.kind, planned: c.planned, actual: c.actual })),
  };
  await q(`UPDATE months SET status='closed', closed_at=now(), summary=$3 WHERE household_id=$1 AND ym=$2`, [hh, ym, summary]);
  return monthView(hh, ym);
}

export async function reopenMonth(hh, ym) {
  await q(`UPDATE months SET status='open', closed_at=NULL WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  return monthView(hh, ym);
}

export async function setPlanned(hh, ym, categoryId, amount, date) {
  const m = await one(`SELECT id, status FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  if (!m) throw new HttpError(400, "Start the month first");
  if (m.status === "closed") throw new HttpError(400, "This month is closed. Reopen it to make changes.");
  const c = await one(`SELECT id FROM categories WHERE id=$1 AND household_id=$2`, [categoryId, hh]);
  if (!c) throw new HttpError(404, "Category not found");
  await q(`INSERT INTO budgets (month_id, category_id, planned) VALUES ($1,$2,$3)
           ON CONFLICT (month_id, category_id) DO UPDATE SET planned=EXCLUDED.planned,
             parts = CASE WHEN budgets.parts IS NULL OR budgets.planned = 0 THEN NULL ELSE (
               SELECT jsonb_agg(jsonb_build_object('date', p->>'date', 'amount', round((p->>'amount')::numeric * EXCLUDED.planned / NULLIF(budgets.planned,0), 2)))
               FROM jsonb_array_elements(budgets.parts) p) END`, [m.id, categoryId, Number(amount) || 0]);
  // one date for the whole amount (for the timeline)
  if (date !== undefined) {
    const d = date ? String(date).slice(0, 10) : null;
    await q(`UPDATE budgets SET parts=$3 WHERE month_id=$1 AND category_id=$2`, [m.id, categoryId, d ? JSON.stringify([{ date: d, amount: Math.round((Number(amount) || 0) * 100) / 100 }]) : null]);
  }
}

export async function monthStatus(hh, ym) {
  const m = await one(`SELECT status FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  return m?.status || null;
}

// ---------- auto categorizing ----------
// Guess from what was picked by hand before, then from past entries, then from common keywords.
export async function guessCategory(hh, description, bankCategory, amount) {
  const guess = await loadGuesser(hh, await categories(hh));
  return guess(description, bankCategory, amount);
}

// A closed month stays closed: anything dated in one lands in the current open month instead (shown as new)
export async function landingYm(hh, ym) {
  if ((await monthStatus(hh, ym)) !== "closed") return ym;
  const open = await one(`SELECT ym FROM months WHERE household_id=$1 AND status='open' ORDER BY ym DESC LIMIT 1`, [hh]);
  if (open) return open.ym;
  let next = ym;
  for (let i = 0; i < 36; i++) { next = shiftYm(next, 1); if ((await monthStatus(hh, next)) !== "closed") return next; }
  return next;
}

// Older lines that were waiting in the old Review list move into the current open month
export async function settleLate(hh) {
  const rows = await q(`SELECT id, ym FROM transactions WHERE household_id=$1 AND needs_review`, [hh]);
  for (const r of rows) await q(`UPDATE transactions SET ym=$1, needs_review=false, cat_auto=(category_id IS NOT NULL) WHERE id=$2`, [await landingYm(hh, r.ym), r.id]);
}

// Insert a transaction respecting closed months
export async function addTransaction(hh, t) {
  const h = await one(`SELECT month_start FROM households WHERE id=$1`, [hh]);
  const ownYm = ymOf(t.date, h?.month_start || 1);
  const ym = await landingYm(hh, ownYm);
  const moved = ym !== ownYm; // dated in a closed month → shown as new in this month
  const needsReview = false;
  // A category the user chose is remembered; otherwise we guess from their past entries
  const picked = t.category_id != null && !t.guessed;
  let categoryId = t.category_id ?? null, auto = false;
  if (!picked) {
    const g = t.category_id != null ? { category_id: t.category_id } : await (t.guesser ? t.guesser(t.description, t.bank_category, Number(t.amount)) : guessCategory(hh, t.description, t.bank_category, Number(t.amount)));
    categoryId = g?.category_id ?? null; auto = categoryId != null;
  }
  const row = await one(
    `INSERT INTO transactions (household_id, account_id, external_id, date, ym, description, amount, category_id, source, needs_review, note, cat_auto)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     ON CONFLICT (household_id, external_id) DO NOTHING RETURNING id`,
    [hh, t.account_id || null, t.external_id || null, t.date, ym, t.description, Number(t.amount), categoryId, t.source || "manual", needsReview, t.note ? String(t.note).slice(0, 500) : null, auto || (moved && categoryId != null)]
  );
  if (row && picked) await learnCategory(hh, t.description, categoryId);
  return row ? { id: row.id, needsReview } : null;
}

// where a main category sits: its current spot, or the bottom for a new one
export const GRP_SORT_SQL = `COALESCE((SELECT grp_sort FROM categories WHERE household_id=$1 AND grp=$2 AND NOT archived LIMIT 1),
  (SELECT MAX(grp_sort)+1 FROM categories WHERE household_id=$1), 0)`;

// Undo starting a month: put everything back on the Start screen (as a saved draft) and un-start it
export async function unstartMonth(hh, ym) {
  const m = await one(`SELECT id, status FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  if (!m) throw new HttpError(400, "That month hasn't been started");
  if (m.status === "closed") throw new HttpError(400, "That month is closed. Reopen it first.");
  const vals = {}, parts = {}, reps = {};
  for (const b of await q(`SELECT b.category_id, b.planned, b.parts, c.sched FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.month_id=$1 AND NOT c.archived`, [m.id])) {
    const id = b.category_id;
    vals[id] = Number(b.planned) ? String(Number(b.planned)) : "";
    if (Array.isArray(b.parts) && b.parts.length) parts[id] = b.parts.map((p) => ({ date: p.date, amount: String(p.amount) }));
    const sc = b.sched;
    if (sc && ["weekly", "biweekly"].includes(sc.freq)) reps[id] = { freq: sc.freq, weekday: sc.weekday ?? 5, anchor: sc.anchor, amount: String(sc.amount || ""), mode: "each" };
  }
  await q(`INSERT INTO start_drafts (household_id, ym, data, updated_at) VALUES ($1,$2,$3,now())
    ON CONFLICT (household_id, ym) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [hh, ym, JSON.stringify({ vals, parts, reps })]);
  await q(`DELETE FROM months WHERE id=$1`, [m.id]); // its budget lines go with it; transactions are kept
  return { ok: true };
}

// Set this month's dates and amounts for one line; the planned total becomes their sum
export async function setParts(hh, ym, categoryId, parts) {
  const m = await one(`SELECT id, status FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  if (!m) throw new HttpError(400, "Start the month first");
  if (m.status === "closed") throw new HttpError(400, "This month is closed. Reopen it to make changes.");
  const c = await one(`SELECT id FROM categories WHERE id=$1 AND household_id=$2`, [categoryId, hh]);
  if (!c) throw new HttpError(404, "Category not found");
  const list = (parts || []).filter((p) => p && p.date && Number(p.amount)).map((p) => ({ date: String(p.date).slice(0, 10), amount: Math.round(Number(p.amount) * 100) / 100 })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const planned = Math.round(list.reduce((s, p) => s + p.amount, 0) * 100) / 100;
  await q(`INSERT INTO budgets (month_id, category_id, planned, parts) VALUES ($1,$2,$3,$4)
           ON CONFLICT (month_id, category_id) DO UPDATE SET planned=EXCLUDED.planned, parts=EXCLUDED.parts`, [m.id, categoryId, planned, list.length ? JSON.stringify(list) : null]);
  return { planned, parts: list };
}
