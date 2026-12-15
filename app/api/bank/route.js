import { q } from "@/lib/db";
import { excludeAccount, includeAccount } from "./sync/lib";
import { requireUser, handle } from "@/lib/auth";
import { plaidReady } from "@/lib/plaid";
export const dynamic = "force-dynamic";
export const GET = handle(async () => {
  const user = await requireUser();
  const accounts = await q(`SELECT a.id, a.name, a.type, a.last4, a.balance, a.synced_at, a.excluded, l.institution, l.id AS link_id
    FROM accounts a JOIN bank_links l ON l.id=a.link_id WHERE a.household_id=$1 ORDER BY l.institution, a.name`, [user.household_id]);
  return { accounts, ready: plaidReady() };
});

// Turn one account on or off
export const PATCH = handle(async (req) => {
  const user = await requireUser();
  const { id, include } = await req.json();
  return include ? includeAccount(user.household_id, Number(id)) : excludeAccount(user.household_id, Number(id));
});
