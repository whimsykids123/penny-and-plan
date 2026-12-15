import { q } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { findPairs } from "@/lib/dupes";
export const dynamic = "force-dynamic";

// Everything that can still be changed (open months + Review)
async function openTx(hh) {
  return q(`SELECT t.*, a.name AS account_name FROM transactions t
    LEFT JOIN accounts a ON a.id=t.account_id
    LEFT JOIN months m ON m.household_id=t.household_id AND m.ym=t.ym
    WHERE t.household_id=$1 AND (t.needs_review OR COALESCE(m.status,'open') <> 'closed')
    ORDER BY t.date, t.id`, [hh]);
}

export const GET = handle(async () => {
  const user = await requireUser();
  const pairs = findPairs(await openTx(user.household_id));
  return { pairs };
});

// Remove the chosen copies. The kept copy picks up the category and note you gave the removed one.
export const POST = handle(async (req) => {
  const user = await requireUser();
  const hh = user.household_id;
  const { remove } = await req.json();
  if (!Array.isArray(remove) || !remove.length) throw new HttpError(400, "Nothing chosen");
  const byId = Object.fromEntries((await openTx(hh)).map((t) => [t.id, t]));
  const pairs = findPairs(Object.values(byId));
  let removed = 0;
  for (const id of remove.map(Number)) {
    const p = pairs.find((x) => x.remove.id === id);
    if (!p) continue;
    const { keep, remove: gone } = p;
    if (gone.category_id && !gone.cat_auto && (keep.category_id == null || keep.cat_auto))
      await q(`UPDATE transactions SET category_id=$1, cat_auto=false WHERE id=$2`, [gone.category_id, keep.id]);
    if (gone.note && !keep.note) await q(`UPDATE transactions SET note=$1 WHERE id=$2`, [gone.note, keep.id]);
    await q(`DELETE FROM transactions WHERE id=$1 AND household_id=$2`, [gone.id, hh]);
    removed++;
  }
  return { removed };
});
