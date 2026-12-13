import { q } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
export const dynamic = "force-dynamic";
// Disconnect a bank (keeps past transactions)
export const DELETE = handle(async (req, { params }) => {
  const user = await requireUser();
  await q(`DELETE FROM bank_links WHERE id=$1 AND household_id=$2`, [Number(params.id), user.household_id]);
  return { ok: true };
});
