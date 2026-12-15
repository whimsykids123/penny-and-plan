import { q, one } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
import { plaid } from "@/lib/plaid";
import { excludeAccount } from "../sync/lib";
export const dynamic = "force-dynamic";
// Disconnect a bank (keeps past transactions unless removeTx=1)
export const DELETE = handle(async (req, { params }) => {
  const user = await requireUser();
  const l = await one(`SELECT * FROM bank_links WHERE id=$1 AND household_id=$2`, [Number(params.id), user.household_id]);
  let removed = 0; const orphans = [];
  if (l && new URL(req.url).searchParams.get("removeTx") === "1") {
    for (const a of await q(`SELECT id FROM accounts WHERE link_id=$1`, [l.id])) { const r = await excludeAccount(user.household_id, a.id); removed += r.removed; orphans.push(...r.orphans.filter((o) => !orphans.some((x) => x.id === o.id))); }
  }
  if (l) {
    await plaid("/item/remove", { access_token: l.access_token }).catch(() => {});
    await q(`DELETE FROM bank_links WHERE id=$1`, [l.id]);
  }
  return { ok: true, removed, orphans };
});
