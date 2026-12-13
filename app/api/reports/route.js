import { q } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => {
  const user = await requireUser();
  const year = new URL(req.url).searchParams.get("year") || String(new Date().getFullYear());
  const hh = user.household_id;
  const byMonth = await q(`SELECT t.ym,
      SUM(CASE WHEN c.kind='income' THEN t.amount ELSE 0 END) AS income,
      SUM(CASE WHEN c.kind='expense' OR c.kind IS NULL THEN -t.amount ELSE 0 END) AS spent
    FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
    WHERE t.household_id=$1 AND t.ym LIKE $2 AND NOT t.needs_review GROUP BY t.ym ORDER BY t.ym`, [hh, `${year}-%`]);
  const byCategory = await q(`SELECT c.id, c.name, c.grp, c.kind, t.ym, SUM(t.amount) AS total
    FROM transactions t JOIN categories c ON c.id=t.category_id
    WHERE t.household_id=$1 AND t.ym LIKE $2 AND NOT t.needs_review GROUP BY c.id, c.name, c.grp, c.kind, t.ym`, [hh, `${year}-%`]);
  const planned = await q(`SELECT m.ym, SUM(CASE WHEN c.kind='expense' THEN b.planned ELSE 0 END) AS planned
    FROM budgets b JOIN months m ON m.id=b.month_id JOIN categories c ON c.id=b.category_id
    WHERE m.household_id=$1 AND m.ym LIKE $2 GROUP BY m.ym`, [hh, `${year}-%`]);
  const months = await q(`SELECT ym, status FROM months WHERE household_id=$1 AND ym LIKE $2 ORDER BY ym`, [hh, `${year}-%`]);
  return { year, byMonth, byCategory, planned, months };
});
