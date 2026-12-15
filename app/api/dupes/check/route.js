import { q } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
import { bestMatch } from "@/lib/dupes";
export const dynamic = "force-dynamic";

// Before a statement is saved: which lines are already in the app (from the bank feed or an earlier upload)?
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { rows } = await req.json();
  if (!Array.isArray(rows) || !rows.length) return { matches: [] };
  const dates = rows.map((r) => r.date).filter(Boolean).sort();
  const pool = await q(`SELECT t.id, t.date, t.description, t.amount, t.source, a.name AS account_name FROM transactions t
    LEFT JOIN accounts a ON a.id=t.account_id
    WHERE t.household_id=$1 AND t.date BETWEEN ($2::date - 5) AND ($3::date + 5)`, [user.household_id, dates[0], dates[dates.length - 1]]);
  const used = new Set();
  const matches = rows.map((r) => {
    const m = bestMatch({ ...r, source: "photo" }, pool, used);
    if (!m) return null;
    used.add(m.id);
    return { id: m.id, date: m.date, description: m.description, source: m.source, account_name: m.account_name };
  });
  return { matches };
});
