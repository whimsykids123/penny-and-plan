import { currentUser, handle } from "@/lib/auth";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const GET = handle(async () => {
  const user = await currentUser();
  if (!user) return { user: null };
  const members = await q(`SELECT name, email FROM users WHERE household_id=$1 ORDER BY id`, [user.household_id]);
  return { user, members, tellerAppId: process.env.TELLER_APP_ID || null, tellerEnv: process.env.TELLER_ENV || "sandbox" };
});
