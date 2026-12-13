import { q } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const GET = handle(async () => {
  const user = await requireUser();
  const accounts = await q(`SELECT a.id, a.name, a.type, a.last4, a.balance, a.synced_at, l.institution, l.id AS link_id
    FROM accounts a JOIN bank_links l ON l.id=a.link_id WHERE a.household_id=$1 ORDER BY l.institution, a.name`, [user.household_id]);
  return { accounts, appId: process.env.TELLER_APP_ID || null, env: process.env.TELLER_ENV || "sandbox" };
});
