import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { categories, monthStatus, setPlanned, GRP_SORT_SQL } from "@/lib/budget";
import { occurrences } from "@/lib/schedule";
export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const user = await requireUser();
  return { items: await categories(user.household_id) };
});
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { name, grp, kind } = await req.json();
  if (!name?.trim()) throw new HttpError(400, "Name is required");
  return one(`INSERT INTO categories (household_id, grp, name, kind, sort, grp_sort) VALUES ($1,$2,$3,$4,999,${GRP_SORT_SQL}) RETURNING *`,
    [user.household_id, grp?.trim() || "Everyday", name.trim(), kind === "income" ? "income" : "expense"]);
});
export const PATCH = handle(async (req) => {
  const user = await requireUser();
  const { id, name, grp, archived, sched, ym, kind, renameGroup, order, groupOrder, removeGroup } = await req.json();
  // new order of the main categories
  if (Array.isArray(groupOrder)) {
    for (let i = 0; i < groupOrder.length; i++) await q(`UPDATE categories SET grp_sort=$1 WHERE grp=$2 AND household_id=$3`, [i, String(groupOrder[i]), user.household_id]);
    return { ok: true };
  }
  // remove a whole main category (its lines are hidden; past transactions are kept)
  if (removeGroup) {
    await q(`UPDATE categories SET archived=true WHERE grp=$1 AND household_id=$2`, [String(removeGroup), user.household_id]);
    return { ok: true };
  }
  // new order of the lines inside a main category
  if (Array.isArray(order)) {
    for (let i = 0; i < order.length; i++) await q(`UPDATE categories SET sort=$1 WHERE id=$2 AND household_id=$3`, [i, Number(order[i]), user.household_id]);
    return { ok: true };
  }
  if (renameGroup) {
    if (!renameGroup.to?.trim()) throw new HttpError(400, "Group name is required");
    await q(`UPDATE categories SET grp=$1 WHERE household_id=$2 AND grp=$3`, [renameGroup.to.trim(), user.household_id, renameGroup.from]);
    return { ok: true };
  }
  if (name !== undefined && !String(name).trim()) throw new HttpError(400, "Name is required");
  if (grp) {
    const cur = await one(`SELECT grp FROM categories WHERE id=$1 AND household_id=$2`, [id, user.household_id]);
    if (cur && cur.grp !== grp) await q(`UPDATE categories SET grp_sort=${GRP_SORT_SQL} WHERE id=$3 AND household_id=$1`, [user.household_id, grp, id]);
  }
  await q(`UPDATE categories SET name=COALESCE($1,name), grp=COALESCE($2,grp), archived=COALESCE($3,archived),
      kind=COALESCE($6,kind) WHERE id=$4 AND household_id=$5`,
    [name ?? null, grp ?? null, archived ?? null, id, user.household_id, kind === "income" || kind === "expense" ? kind : null]);
  let planned = null;
  if (sched !== undefined) {
    const clean = sched && sched.freq ? {
      freq: sched.freq, weekday: sched.weekday != null ? Number(sched.weekday) : undefined,
      anchor: sched.anchor || undefined, day: sched.day ? Number(sched.day) : undefined,
      days: Array.isArray(sched.days) ? sched.days.map(Number) : undefined, amount: Number(sched.amount) || 0,
    } : null;
    await q(`UPDATE categories SET sched=$1 WHERE id=$2 AND household_id=$3`, [clean, id, user.household_id]);
    // update this month's planned amount to match the schedule (only if the month is open)
    if (clean && clean.amount && ym && (await monthStatus(user.household_id, ym)) === "open") {
      planned = Math.round(clean.amount * occurrences(clean, ym).length * 100) / 100;
      await setPlanned(user.household_id, ym, id, planned);
    }
  }
  return { ok: true, planned };
});
