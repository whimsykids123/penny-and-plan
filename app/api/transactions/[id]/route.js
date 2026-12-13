import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { monthStatus } from "@/lib/budget";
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
    await q(`UPDATE transactions SET ym=$1, needs_review=false, category_id=COALESCE($2, category_id) WHERE id=$3`,
      [b.assign_ym, b.category_id ?? null, t.id]);
    return { ok: true };
  }
  if (!t.needs_review && (await monthStatus(hh, t.ym)) === "closed") throw new HttpError(400, "This month is closed. Reopen it to make changes.");
  await q(`UPDATE transactions SET category_id=$1, description=COALESCE($2,description), amount=COALESCE($3,amount), note=$5 WHERE id=$4`,
    [b.category_id === undefined ? t.category_id : b.category_id, b.description ?? null, b.amount ?? null, t.id, b.note === undefined ? t.note : (b.note || null)]);
  return { ok: true };
});

export const DELETE = handle(async (req, { params }) => {
  const user = await requireUser();
  const t = await one(`SELECT * FROM transactions WHERE id=$1 AND household_id=$2`, [Number(params.id), user.household_id]);
  if (!t) throw new HttpError(404, "Not found");
  if (!t.needs_review && (await monthStatus(user.household_id, t.ym)) === "closed") throw new HttpError(400, "This month is closed. Reopen it to make changes.");
  await q(`DELETE FROM transactions WHERE id=$1`, [t.id]);
  return { ok: true };
});
