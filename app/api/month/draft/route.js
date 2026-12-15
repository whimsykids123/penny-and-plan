import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

// A month's budget that's being set up but not started yet — saved as you type
export const GET = handle(async (req) => {
  const user = await requireUser();
  const ym = new URL(req.url).searchParams.get("ym");
  return { draft: await one(`SELECT data, updated_at FROM start_drafts WHERE household_id=$1 AND ym=$2`, [user.household_id, ym]) };
});
export const PUT = handle(async (req) => {
  const user = await requireUser();
  const { ym, data } = await req.json();
  if (!/^\d{4}-\d{2}$/.test(ym || "")) throw new HttpError(400, "Bad month");
  await q(`INSERT INTO start_drafts (household_id, ym, data, updated_at) VALUES ($1,$2,$3,now())
    ON CONFLICT (household_id, ym) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [user.household_id, ym, JSON.stringify(data).slice(0, 200000)]);
  return { ok: true };
});
export const DELETE = handle(async (req) => {
  const user = await requireUser();
  await q(`DELETE FROM start_drafts WHERE household_id=$1 AND ym=$2`, [user.household_id, new URL(req.url).searchParams.get("ym")]);
  return { ok: true };
});
