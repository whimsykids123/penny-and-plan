import { q, one } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const GET = handle(async () => {
  const user = await requireUser();
  const bal = await one(`SELECT COALESCE(SUM(amount),0) AS b FROM transactions WHERE household_id=$1 AND source='cash'`, [user.household_id]);
  const items = await q(`SELECT t.*, c.name AS category_name FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
    WHERE t.household_id=$1 AND t.source='cash' ORDER BY t.date DESC, t.id DESC LIMIT 100`, [user.household_id]);
  return { balance: Number(bal.b), items };
});
