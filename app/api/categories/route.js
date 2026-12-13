import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { categories, monthStatus, setPlanned } from "@/lib/budget";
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
  return one(`INSERT INTO categories (household_id, name, grp, kind, sort) VALUES ($1,$2,$3,$4,999) RETURNING *`,
    [user.household_id, name.trim(), grp?.trim() || "Everyday", kind === "income" ? "income" : "expense"]);
});
export const PATCH = handle(async (req) => {
  const user = await requireUser();
  const { id, name, grp, archived, sched, ym } = await req.json();
  await q(`UPDATE categories SET name=COALESCE($1,name), grp=COALESCE($2,grp), archived=COALESCE($3,archived) WHERE id=$4 AND household_id=$5`,
    [name ?? null, grp ?? null, archived ?? null, id, user.household_id]);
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
