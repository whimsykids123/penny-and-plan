import { learnCategory } from "@/lib/guess";
import { q } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { addTransaction, currentYm, categories } from "@/lib/budget";
import { loadGuesser } from "@/lib/guess";
export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  const user = await requireUser();
  const sp = new URL(req.url).searchParams;
  const view = sp.get("view");
  if (view === "review") {
    return { items: await q(`SELECT t.*, a.name AS account_name FROM transactions t LEFT JOIN accounts a ON a.id=t.account_id
      WHERE t.household_id=$1 AND t.needs_review ORDER BY t.date DESC, t.id DESC`, [user.household_id]) };
  }
  const ym = sp.get("ym") || currentYm();
  const params = [user.household_id, ym];
  let extra = "";
  if (sp.get("category")) { params.push(Number(sp.get("category"))); extra += ` AND t.category_id=$${params.length}`; }
  if (sp.get("uncategorized")) extra += ` AND t.category_id IS NULL`;
  // new = not reviewed by you yet (no category, or only our guess)
  if (sp.get("unreviewed")) extra += ` AND (t.category_id IS NULL OR t.cat_auto)`;
  if (sp.get("cash")) extra += ` AND t.source='cash'`;
  // which account or card it came from
  const acct = sp.get("account");
  if (acct === "cash" || acct === "manual" || acct === "photo") { params.push(acct); extra += ` AND t.source=$${params.length} AND t.account_id IS NULL`; }
  else if (acct) { params.push(Number(acct)); extra += ` AND t.account_id=$${params.length}`; }
  return { items: await q(`SELECT t.*, a.name AS account_name FROM transactions t LEFT JOIN accounts a ON a.id=t.account_id
    WHERE t.household_id=$1 AND t.ym=$2 AND NOT t.needs_review${extra} ORDER BY t.date DESC, t.id DESC`, params) };
});

export const POST = handle(async (req) => {
  const user = await requireUser();
  const body = await req.json();
  const items = Array.isArray(body.items) ? body.items : [body];
  let added = 0, review = 0;
  // one guesser for the whole batch; refreshed whenever the user's own pick teaches it something
  const cats = await categories(user.household_id);
  let guesser = await loadGuesser(user.household_id, cats);
  const mine = new Set((await q(`SELECT id FROM accounts WHERE household_id=$1`, [user.household_id])).map((a) => a.id));
  for (const it of items) {
    if (!it.date || !it.description || it.amount === undefined || isNaN(Number(it.amount))) throw new HttpError(400, "Each transaction needs a date, description and amount");
    const r = await addTransaction(user.household_id, {
      date: it.date, description: String(it.description).slice(0, 200), amount: Number(it.amount),
      category_id: it.category_id ? Number(it.category_id) : undefined, guessed: !!it.guessed, guesser, source: it.source || "manual",
      external_id: it.external_id || null, note: it.note || null, account_id: mine.has(Number(it.account_id)) ? Number(it.account_id) : null,
    });
    if (r) { added++; if (r.needsReview) review++; }
    if (r && it.category_id && !it.guessed && items.length > 1) guesser = await loadGuesser(user.household_id, cats);
  }
  return { added, review };
});

// Change the category of several lines at once (the "change similar items too?" pop-up)
export const PATCH = handle(async (req) => {
  const user = await requireUser();
  const hh = user.household_id;
  const { ids, category_id } = await req.json();
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Boolean);
  if (!list.length || !category_id) return { changed: 0 };
  const r = await q(`UPDATE transactions t SET category_id=$1, cat_auto=false
    WHERE t.household_id=$2 AND t.id = ANY($3) AND NOT EXISTS (SELECT 1 FROM months m WHERE m.household_id=t.household_id AND m.ym=t.ym AND m.status='closed')
    RETURNING t.description`, [Number(category_id), hh, list]);
  for (const d of [...new Set(r.map((x) => x.description))].slice(0, 50)) await learnCategory(hh, d, Number(category_id));
  return { changed: r.length };
});
