import { q } from "@/lib/db";
import { requireUser, handle, encrypt, HttpError } from "@/lib/auth";
import { THEMES } from "@/lib/themes";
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
  if (b.ai_key !== undefined) {
    const v = b.ai_key ? encrypt(String(b.ai_key).trim()) : null;
    await q(`UPDATE households SET ai_key=$1 WHERE id=$2`, [v, user.household_id]);
  }
  return { ok: true };
});
