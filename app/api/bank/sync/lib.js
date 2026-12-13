import { q, one } from "@/lib/db";
import { tellerGet } from "@/lib/teller";
import { addTransaction } from "@/lib/budget";

export async function syncLink(hh, link) {
  const accts = await tellerGet("/accounts", link.access_token);
  let added = 0, review = 0;
  for (const a of accts) {
    if (a.status && a.status !== "open") continue;
    let bal = null;
    try {
      const b = await tellerGet(`/accounts/${a.id}/balances`, link.access_token);
      bal = a.type === "credit" ? -Number(b.ledger || 0) : Number(b.available ?? b.ledger ?? 0);
    } catch {}
    const acc = await one(`INSERT INTO accounts (household_id, link_id, external_id, name, type, last4, balance, synced_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,now())
      ON CONFLICT (external_id) DO UPDATE SET balance=COALESCE(EXCLUDED.balance, accounts.balance), synced_at=now(), name=EXCLUDED.name
      RETURNING id`, [hh, link.id, a.id, a.name, a.type, a.last_four, bal]);
    const txs = await tellerGet(`/accounts/${a.id}/transactions?count=250`, link.access_token);
    for (const t of txs) {
      if (t.status === "pending") continue;
      let amount = Number(t.amount);
      if (a.type === "credit") amount = -amount; // credit card charges come in positive
      const r = await addTransaction(hh, {
        external_id: t.id, account_id: acc.id, date: t.date,
        description: t.details?.counterparty?.name || t.description,
        amount, source: "bank", teller_category: t.details?.category,
      });
      if (r) { added++; if (r.needsReview) review++; }
    }
  }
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
