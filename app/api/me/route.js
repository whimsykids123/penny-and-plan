import { currentUser, handle } from "@/lib/auth";
import { q } from "@/lib/db";
import { plaidReady } from "@/lib/plaid";
export const dynamic = "force-dynamic";
export const GET = handle(async () => {
  const user = await currentUser();
  if (!user) return { user: null };
  const members = await q(`SELECT name, email FROM users WHERE household_id=$1 ORDER BY id`, [user.household_id]);
  return { user, members, bankReady: plaidReady() };
});
