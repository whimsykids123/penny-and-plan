import { q } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

export const POST = handle(async (req) => {
  const user = await requireUser();
  const { budget_style, categories, householdName } = await req.json();
  if (!Array.isArray(categories) || !categories.length) throw new HttpError(400, "Pick at least one category");
  const existing = await q(`SELECT COUNT(*)::int n FROM categories WHERE household_id=$1`, [user.household_id]);
  if (existing[0].n === 0) {
    let i = 0;
    for (const c of categories) {
      if (!c.name?.trim()) continue;
      await q(`INSERT INTO categories (household_id, name, grp, kind, sort) VALUES ($1,$2,$3,$4,$5)`,
        [user.household_id, c.name.trim(), c.grp || "Everyday", c.kind === "income" ? "income" : "expense", i++]);
    }
    // Transfers (card payments, moving money between accounts) don't count as spending or income
    await q(`INSERT INTO categories (household_id, name, grp, kind, sort) VALUES ($1,'Transfers','Transfers','transfer',9999)`, [user.household_id]);
  }
  await q(`UPDATE households SET budget_style=$1, setup_done=true, name=COALESCE(NULLIF($3,''), name) WHERE id=$2`,
    [budget_style === "limits" ? "limits" : "zero", user.household_id, householdName || ""]);
  return { ok: true };
});
