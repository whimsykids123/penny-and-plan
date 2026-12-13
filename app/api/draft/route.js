import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

// The statement being reviewed is saved here as it's edited, so nothing is lost if the page closes
export const GET = handle(async () => {
  const user = await requireUser();
  const d = await one(`SELECT rows, history, updated_at FROM drafts WHERE household_id=$1`, [user.household_id]);
  return { draft: d && Array.isArray(d.rows) && d.rows.length ? d : null };
});
export const PUT = handle(async (req) => {
  const user = await requireUser();
  const { rows, history } = await req.json();
  if (!Array.isArray(rows)) throw new HttpError(400, "Bad draft");
  if (JSON.stringify(rows).length > 500000) throw new HttpError(400, "Statement too large to save");
  await q(`INSERT INTO drafts (household_id, rows, history, user_id, updated_at) VALUES ($1,$2,$3,$4,now())
    ON CONFLICT (household_id) DO UPDATE SET rows=EXCLUDED.rows, history=EXCLUDED.history, user_id=EXCLUDED.user_id, updated_at=now()`,
    [user.household_id, JSON.stringify(rows), !!history, user.id]);
  return { ok: true };
});
export const DELETE = handle(async () => {
  const user = await requireUser();
  await q(`DELETE FROM drafts WHERE household_id=$1`, [user.household_id]);
  return { ok: true };
});
