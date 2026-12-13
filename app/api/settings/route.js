import { q } from "@/lib/db";
import { requireUser, handle, encrypt, HttpError } from "@/lib/auth";
import { THEMES } from "@/lib/themes";
import { ymOf } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const PATCH = handle(async (req) => {
  const user = await requireUser();
  const b = await req.json();
  if (b.theme) {
    if (!THEMES[b.theme]) throw new HttpError(400, "Unknown theme");
    await q(`UPDATE users SET theme=$1 WHERE id=$2`, [b.theme, user.id]);
  }
  if (b.name) await q(`UPDATE users SET name=$1 WHERE id=$2`, [b.name.trim(), user.id]);
  if (b.budget_style) await q(`UPDATE households SET budget_style=$1 WHERE id=$2`, [b.budget_style === "limits" ? "limits" : "zero", user.household_id]);
  if (b.household_name) await q(`UPDATE households SET name=$1 WHERE id=$2`, [b.household_name.trim(), user.household_id]);
  if (b.prefs && typeof b.prefs === "object") {
    await q(`UPDATE users SET prefs = prefs || $1::jsonb WHERE id=$2`, [JSON.stringify(b.prefs).slice(0, 5000), user.id]);
  }
  if (b.month_start !== undefined) {
    const ms = Math.min(28, Math.max(1, Number(b.month_start) || 1));
    await q(`UPDATE households SET month_start=$1 WHERE id=$2`, [ms, user.household_id]);
    // re-file transactions that aren't in a closed month
    const txs = await q(`SELECT t.id, t.date::text AS date FROM transactions t
      WHERE t.household_id=$1 AND NOT EXISTS (SELECT 1 FROM months m WHERE m.household_id=t.household_id AND m.ym=t.ym AND m.status='closed')`, [user.household_id]);
    for (const t of txs) {
      const ym = ymOf(t.date, ms);
      const closed = await q(`SELECT 1 FROM months WHERE household_id=$1 AND ym=$2 AND status='closed'`, [user.household_id, ym]);
      await q(`UPDATE transactions SET ym=$1, needs_review=$2 WHERE id=$3`, [ym, closed.length > 0, t.id]);
    }
  }
  if (b.ai_key !== undefined) {
    const v = b.ai_key ? encrypt(String(b.ai_key).trim()) : null;
    await q(`UPDATE households SET ai_key=$1 WHERE id=$2`, [v, user.household_id]);
  }
  return { ok: true };
});
