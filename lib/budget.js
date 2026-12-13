import { q, one } from "./db";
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
  return q(`SELECT id, name, grp, kind, sort, sched FROM categories WHERE household_id=$1 AND NOT archived ORDER BY kind DESC, grp, sort, id`, [hh]);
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
  const month = await one(`SELECT * FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  const cats = await categories(hh);
  const planned = {};
  if (month) {
    for (const b of await q(`SELECT category_id, planned FROM budgets WHERE month_id=$1`, [month.id])) planned[b.category_id] = num(b.planned);
  }
  const actual = await actualsFor(hh, ym);
  const list = cats.map((c) => ({ ...c, planned: planned[c.id] || 0, actual: actual[c.id] || 0 }));
  const inc = list.filter((c) => c.kind === "income");
  const exp = list.filter((c) => c.kind === "expense");
  const sum = (a, k) => a.reduce((s, c) => s + c[k], 0);
  const uncategorized = await one(
    `SELECT COUNT(*)::int AS n FROM transactions WHERE household_id=$1 AND ym=$2 AND category_id IS NULL AND NOT needs_review`, [hh, ym]);
  const review = await one(`SELECT COUNT(*)::int AS n FROM transactions WHERE household_id=$1 AND needs_review`, [hh]);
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
    review: review.n,
    latestOpen: latestOpen?.ym || null,
  };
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
  const lastMonth = await one(`SELECT id FROM months WHERE household_id=$1 AND ym<$2 ORDER BY ym DESC LIMIT 1`, [hh, ym]);
  const lastPlanned = {};
  if (lastMonth) for (const b of await q(`SELECT category_id, planned FROM budgets WHERE month_id=$1`, [lastMonth.id])) lastPlanned[b.category_id] = num(b.planned);
  return cats.filter((c) => c.kind !== "transfer").map((c) => {
    const rows = hist.filter((h) => h.category_id === c.id);
    const total = rows.reduce((s, r) => s + (c.kind === "income" ? num(r.total) : -num(r.total)), 0);
    const avg = monthsWithData.size ? total / monthsWithData.size : 0;
    let suggested = avg > 0 ? round5(avg) : (lastPlanned[c.id] || 0);
    let basis = avg > 0 ? `avg of last ${monthsWithData.size} mo.` : lastPlanned[c.id] ? "last month's plan" : "no history";
    if (c.sched && Number(c.sched.amount) > 0) {
      const n = occurrences(c.sched, ym).length;
      suggested = Math.round(Number(c.sched.amount) * n * 100) / 100;
      basis = `${n} × $${Number(c.sched.amount).toLocaleString()} this month`;
    }
    return { ...c, suggested, basis, lastPlanned: lastPlanned[c.id] || 0 };
  });
}

export async function startMonth(hh, ym, amounts) {
  const existing = await one(`SELECT id FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  if (existing) throw new HttpError(400, "That month is already started");
  const m = await one(`INSERT INTO months (household_id, ym) VALUES ($1,$2) RETURNING id`, [hh, ym]);
  for (const [cid, amt] of Object.entries(amounts || {})) {
    await q(`INSERT INTO budgets (month_id, category_id, planned) SELECT $1, id, $3 FROM categories WHERE id=$2 AND household_id=$4`,
      [m.id, Number(cid), Number(amt) || 0, hh]);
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

export async function setPlanned(hh, ym, categoryId, amount) {
  const m = await one(`SELECT id, status FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  if (!m) throw new HttpError(400, "Start the month first");
  if (m.status === "closed") throw new HttpError(400, "This month is closed. Reopen it to make changes.");
  const c = await one(`SELECT id FROM categories WHERE id=$1 AND household_id=$2`, [categoryId, hh]);
  if (!c) throw new HttpError(404, "Category not found");
  await q(`INSERT INTO budgets (month_id, category_id, planned) VALUES ($1,$2,$3)
           ON CONFLICT (month_id, category_id) DO UPDATE SET planned=EXCLUDED.planned`, [m.id, categoryId, Number(amount) || 0]);
}

export async function monthStatus(hh, ym) {
  const m = await one(`SELECT status FROM months WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  return m?.status || null;
}

// ---------- auto categorizing ----------
const KEYWORDS = [
  [/grocer|supermarket|shoprite|stop ?& ?shop|whole foods|trader joe|aldi|kroger|costco|wegmans|food lion|publix|safeway/i, ["Groceries"]],
  [/restaurant|dining|cafe|coffee|starbucks|dunkin|pizza|grubhub|doordash|uber ?eats|mcdonald|chipotle|bar & grill|deli/i, ["Dining Out", "Restaurants", "Dining"]],
  [/fuel|gas station|shell|exxon|mobil|sunoco|bp |chevron|wawa|quickchek|speedway/i, ["Gas", "Fuel"]],
  [/electric|pseg|con ?ed|water|sewer|utility|utilities|gas & electric|jcp&l/i, ["Utilities"]],
  [/verizon|t-mobile|at&t|comcast|xfinity|optimum|spectrum|phone|internet|wireless/i, ["Phone & Internet", "Phone", "Internet"]],
  [/insurance|geico|progressive|allstate|state farm/i, ["Car Insurance", "Insurance"]],
  [/pharmacy|cvs|walgreens|rite aid|doctor|medical|dental|health/i, ["Health", "Medical"]],
  [/amazon|target|walmart|shopping|clothing|apparel|old navy|gap|zara|h&m/i, ["Clothing", "Shopping", "Household"]],
  [/rent|mortgage|landlord/i, ["Rent / Mortgage", "Rent", "Mortgage"]],
  [/payment thank you|autopay payment|online payment|card payment|transfer to|transfer from|online transfer|epay/i, ["Transfers"]],
  [/payroll|direct dep|salary|paycheck/i, ["Paycheck", "Salary"]],
  [/charity|donation|tzedakah|church|synagogue|shul/i, ["Giving", "Charity"]],
];
const normDesc = (s) => String(s || "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");

export async function guessCategory(hh, description, bankCategory, amount) {
  const key = normDesc(description);
  if (key) {
    const prev = await one(
      `SELECT category_id, COUNT(*) n FROM transactions WHERE household_id=$1 AND category_id IS NOT NULL
       AND lower(regexp_replace(description,'[^a-zA-Z ]',' ','g')) LIKE $2 GROUP BY category_id ORDER BY n DESC LIMIT 1`,
      [hh, `%${key}%`]
    );
    if (prev) return prev.category_id;
  }
  const cats = await categories(hh);
  const text = `${description} ${bankCategory || ""}`;
  for (const [re, names] of KEYWORDS) {
    if (re.test(text)) {
      const hit = cats.find((c) => names.some((n) => c.name.toLowerCase() === n.toLowerCase()));
      if (hit) return hit.id;
    }
  }
  if (amount > 0) {
    const inc = cats.find((c) => c.kind === "income");
    if (inc && /payroll|deposit|salary/i.test(text)) return inc.id;
  }
  return null;
}

// Insert a transaction respecting closed months
export async function addTransaction(hh, t) {
  const h = await one(`SELECT month_start FROM households WHERE id=$1`, [hh]);
  const ym = ymOf(t.date, h?.month_start || 1);
  const status = await monthStatus(hh, ym);
  const needsReview = status === "closed";
  const categoryId = t.category_id !== undefined ? t.category_id : await guessCategory(hh, t.description, t.bank_category, Number(t.amount));
  const row = await one(
    `INSERT INTO transactions (household_id, account_id, external_id, date, ym, description, amount, category_id, source, needs_review, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (household_id, external_id) DO NOTHING RETURNING id`,
    [hh, t.account_id || null, t.external_id || null, t.date, ym, t.description, Number(t.amount), categoryId, t.source || "manual", needsReview, t.note ? String(t.note).slice(0, 500) : null]
  );
  return row ? { id: row.id, needsReview } : null;
}
