import { loadGuesser } from "@/lib/guess";
import { q, one } from "@/lib/db";
import { plaid, categoryHint } from "@/lib/plaid";
import { addTransaction, monthStatus, categories } from "@/lib/budget";

export async function syncLink(hh, link) {
  // accounts + balances
  const acc = await plaid("/accounts/get", { access_token: link.access_token });
  const ids = {};
  for (const a of acc.accounts) {
    const b = a.balances || {};
    const bal = a.type === "credit" || a.type === "loan" ? -Number(b.current || 0) : Number(b.available ?? b.current ?? 0);
    const row = await one(`INSERT INTO accounts (household_id, link_id, external_id, name, type, last4, balance, synced_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,now())
      ON CONFLICT (external_id) DO UPDATE SET balance=EXCLUDED.balance, synced_at=now(), name=EXCLUDED.name
      RETURNING id`, [hh, link.id, a.account_id, a.official_name || a.name, a.type, a.mask, bal]);
    ids[a.account_id] = { id: row.id, type: a.type };
  }
  // transactions (incremental)
  let cursor = link.cursor || undefined, more = true, added = 0, review = 0;
  const guesser = await loadGuesser(hh, await categories(hh)); // guesses from past entries
  while (more) {
    const t = await plaid("/transactions/sync", { access_token: link.access_token, cursor, count: 250 });
    for (const x of [...t.added, ...t.modified]) {
      if (x.pending) continue;
      const a = ids[x.account_id];
      if (!a || a.type === "investment") continue;
      const r = await addTransaction(hh, {
        external_id: x.transaction_id, account_id: a.id, date: x.date,
        description: x.merchant_name || x.name,
        amount: -Number(x.amount), // Plaid: positive = money out
        source: "bank", guesser, bank_category: categoryHint(x.personal_finance_category),
      });
      if (r) { added++; if (r.needsReview) review++; }
    }
    for (const x of t.removed || []) {
      const old = await one(`SELECT id, ym, needs_review FROM transactions WHERE household_id=$1 AND external_id=$2`, [hh, x.transaction_id]);
      if (old && (old.needs_review || (await monthStatus(hh, old.ym)) !== "closed")) await q(`DELETE FROM transactions WHERE id=$1`, [old.id]);
    }
    cursor = t.next_cursor;
    more = t.has_more;
  }
  await q(`UPDATE bank_links SET cursor=$1 WHERE id=$2`, [cursor, link.id]);
  return { added, review };
}

export async function syncAll(hh) {
  const links = await q(`SELECT * FROM bank_links WHERE household_id=$1`, [hh]);
  let added = 0, review = 0; const errors = [];
  for (const l of links) {
    try { const r = await syncLink(hh, l); added += r.added; review += r.review; }
    catch (e) { errors.push(`${l.institution || "Bank"}: ${e.message}`); }
  }
  return { added, review, errors };
}
