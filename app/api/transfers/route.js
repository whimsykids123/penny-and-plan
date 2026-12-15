import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { findTransferIssues } from "@/lib/transfers";
export const dynamic = "force-dynamic";

async function load(hh) {
  const [txs, accounts, tc] = await Promise.all([
    q(`SELECT t.id, t.date, t.amount, t.description, t.account_id, t.source, t.category_id, t.transfer_ok, a.name AS account_name, c.kind AS cat_kind
      FROM transactions t LEFT JOIN accounts a ON a.id=t.account_id LEFT JOIN categories c ON c.id=t.category_id
      LEFT JOIN months m ON m.household_id=t.household_id AND m.ym=t.ym
      WHERE t.household_id=$1 AND (t.needs_review OR COALESCE(m.status,'open') <> 'closed') ORDER BY t.date, t.id`, [hh]),
    q(`SELECT a.id, a.name, a.type, a.last4, l.institution FROM accounts a LEFT JOIN bank_links l ON l.id=a.link_id WHERE a.household_id=$1`, [hh]),
    one(`SELECT id FROM categories WHERE household_id=$1 AND kind='transfer' AND NOT archived ORDER BY id LIMIT 1`, [hh]),
  ]);
  return { issues: findTransferIssues(txs, accounts, tc?.id), transferCat: tc?.id || null };
}

export const GET = handle(async () => {
  const user = await requireUser();
  return load(user.household_id);
});

// fixes: [{ ids, to: "transfer" }] | [{ ids, category_id }] (count as spending) | [{ ids, ok: true }] (leave it as is)
export const POST = handle(async (req) => {
  const user = await requireUser();
  const hh = user.household_id;
  const { fixes } = await req.json();
  if (!Array.isArray(fixes)) throw new HttpError(400, "Nothing to fix");
  let tc = (await one(`SELECT id FROM categories WHERE household_id=$1 AND kind='transfer' AND NOT archived ORDER BY id LIMIT 1`, [hh]))?.id;
  if (!tc) tc = (await one(`INSERT INTO categories (household_id, name, grp, kind, sort) VALUES ($1,'Transfers','Transfers','transfer',9999) RETURNING id`, [hh])).id;
  let n = 0;
  for (const f of fixes) {
    const ids = (f.ids || []).map(Number).filter(Boolean);
    if (!ids.length) continue;
    if (f.ok) await q(`UPDATE transactions SET transfer_ok=true WHERE household_id=$1 AND id = ANY($2)`, [hh, ids]);
    else if (f.to === "transfer") await q(`UPDATE transactions SET category_id=$3, cat_auto=false WHERE household_id=$1 AND id = ANY($2)`, [hh, ids, tc]);
    else if (f.category_id) {
      const c = await one(`SELECT id FROM categories WHERE id=$1 AND household_id=$2`, [Number(f.category_id), hh]);
      if (!c) throw new HttpError(400, "Category not found");
      await q(`UPDATE transactions SET category_id=$3, cat_auto=false, transfer_ok=true WHERE household_id=$1 AND id = ANY($2)`, [hh, ids, c.id]);
    } else continue;
    n += ids.length;
  }
  return { fixed: n };
});
