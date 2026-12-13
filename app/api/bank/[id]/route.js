import { q, one } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
import { plaid } from "@/lib/plaid";
export const dynamic = "force-dynamic";
// Disconnect a bank (keeps past transactions)
export const DELETE = handle(async (req, { params }) => {
  const user = await requireUser();
  const l = await one(`SELECT * FROM bank_links WHERE id=$1 AND household_id=$2`, [Number(params.id), user.household_id]);
  if (l) {
    await plaid("/item/remove", { access_token: l.access_token }).catch(() => {});
    await q(`DELETE FROM bank_links WHERE id=$1`, [l.id]);
  }
  return { ok: true };
});
