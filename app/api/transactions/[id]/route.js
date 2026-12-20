import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { monthStatus, ymOf } from "@/lib/budget";
import { learnCategory } from "@/lib/guess";
import { tokens, similarity } from "@/lib/guess-core";
export const dynamic = "force-dynamic";

export const PATCH = handle(async (req, { params }) => {
  const user = await requireUser();
  const hh = user.household_id;
  const t = await one(`SELECT * FROM transactions WHERE id=$1 AND household_id=$2`, [Number(params.id), hh]);
  if (!t) throw new HttpError(404, "Not found");
  const b = await req.json();
  // assigning a review item to a month
  if (b.assign_ym) {
    const st = await monthStatus(hh, b.assign_ym);
    if (st === "closed") throw new HttpError(400, "That month is closed. Reopen it first, or pick an open month.");
    await q(`UPDATE transactions SET ym=$1, needs_review=false, category_id=COALESCE($2, category_id), cat_auto=(cat_auto AND $2::int IS NULL) WHERE id=$3`,
      [b.assign_ym, b.category_id ?? null, t.id]);
    if (b.category_id) await learnCategory(hh, t.description, b.category_id);
    return { ok: true };
  }
  if (!t.needs_review && (await monthStatus(hh, t.ym)) === "closed") throw new HttpError(400, "This month is closed. Reopen it to make changes.");
  // a new date (not for lines that came from the bank) — it moves to that date's month
  if (b.date && t.source !== "bank" && String(b.date).slice(0, 10) !== String(t.date instanceof Date ? t.date.toISOString() : t.date).slice(0, 10)) {
    const h = await one(`SELECT month_start FROM households WHERE id=$1`, [hh]);
    const ym = ymOf(b.date, h?.month_start || 1);
    if ((await monthStatus(hh, ym)) === "closed") throw new HttpError(400, "That date is in a closed month. Reopen it first.");
    await q(`UPDATE transactions SET date=$1, ym=$2 WHERE id=$3`, [b.date, ym, t.id]);
  }
  // paid in cash? (not for lines that came from the bank)
  if (typeof b.cash === "boolean" && t.source !== "bank") await q(`UPDATE transactions SET source=$1 WHERE id=$2`, [b.cash ? "cash" : (t.source === "cash" ? "manual" : t.source), t.id]);
  // Picking (or confirming) a category by hand teaches the app for next time
  const chose = b.category_id !== undefined;
  await q(`UPDATE transactions SET category_id=$1, description=COALESCE($2,description), amount=COALESCE($3,amount), note=$5, cat_auto=$6 WHERE id=$4`,
    [chose ? b.category_id : t.category_id, b.description ?? null, b.amount ?? null, t.id, b.note === undefined ? t.note : (b.note || null), chose ? false : t.cat_auto]);
  if (chose && b.category_id && (b.category_id !== t.category_id || t.cat_auto || b.description)) await learnCategory(hh, b.description ?? t.description, b.category_id);
  // …and finds other lines from the same place in this same month only (never past months), so the screen can ask which ones to change too
  let similar = [];
  if (chose && b.category_id && b.category_id !== t.category_id) {
    const mine = tokens(b.description ?? t.description);
    if (mine.length) {
      const rows = await q(`SELECT t.id, t.date, t.description, t.amount, t.category_id FROM transactions t LEFT JOIN months m ON m.household_id=t.household_id AND m.ym=t.ym
        WHERE t.household_id=$1 AND t.id<>$2 AND t.category_id IS DISTINCT FROM $4::int AND NOT t.needs_review AND COALESCE(m.status,'') <> 'closed'
          AND sign(t.amount)=sign($3::numeric) AND t.ym=$5 ORDER BY t.date DESC LIMIT 3000`, [hh, t.id, b.amount ?? t.amount, b.category_id, t.ym]);
      similar = rows.filter((o) => similarity(mine, tokens(o.description)) >= 0.7).slice(0, 200);
    }
  }
  return { ok: true, also: 0, similar, category_id: b.category_id };

});

export const DELETE = handle(async (req, { params }) => {
  const user = await requireUser();
  const t = await one(`SELECT * FROM transactions WHERE id=$1 AND household_id=$2`, [Number(params.id), user.household_id]);
  if (!t) throw new HttpError(404, "Not found");
  if (!t.needs_review && (await monthStatus(user.household_id, t.ym)) === "closed") throw new HttpError(400, "This month is closed. Reopen it to make changes.");
  await q(`DELETE FROM transactions WHERE id=$1`, [t.id]);
  return { ok: true };
});
