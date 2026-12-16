import { loadGuesser } from "@/lib/guess";
import { q, one } from "@/lib/db";
import { plaid, categoryHint } from "@/lib/plaid";
import { looksLikeMove, targetOf } from "@/lib/transfers";
import { addTransaction, monthStatus, categories, ymOf } from "@/lib/budget";

// The month a new bank starts from: the earliest open month, or this month if none is open
export async function firstBudgetYm(hh) {
  const h = await one(`SELECT month_start FROM households WHERE id=$1`, [hh]);
  const open = await one(`SELECT ym FROM months WHERE household_id=$1 AND status='open' ORDER BY ym LIMIT 1`, [hh]);
  return open?.ym || ymOf(new Date().toISOString().slice(0, 10), h?.month_start || 1);
}

export async function syncLink(hh, link) {
  const ms = (await one(`SELECT month_start FROM households WHERE id=$1`, [hh]))?.month_start || 1;
  // Banks linked before the start-month rule: set their start month once and clear out the older
  // history they brought in (only lines nobody categorized by hand; closed months aren't touched)
  if (!link.from_ym) {
    link.from_ym = await firstBudgetYm(hh);
    await q(`UPDATE bank_links SET from_ym=$1 WHERE id=$2`, [link.from_ym, link.id]);
    await q(`DELETE FROM transactions t USING accounts a
      WHERE a.id=t.account_id AND a.link_id=$2 AND t.household_id=$1 AND t.source='bank' AND t.ym < $3
        AND (t.category_id IS NULL OR t.cat_auto)
        AND NOT EXISTS (SELECT 1 FROM months m WHERE m.household_id=t.household_id AND m.ym=t.ym AND m.status='closed')`,
      [hh, link.id, link.from_ym]);
  }
  // accounts + balances
  const acc = await plaid("/accounts/get", { access_token: link.access_token });
  const ids = {};
  for (const a of acc.accounts) {
    const b = a.balances || {};
    const bal = a.type === "credit" || a.type === "loan" ? -Number(b.current || 0) : Number(b.available ?? b.current ?? 0);
    const row = await one(`INSERT INTO accounts (household_id, link_id, external_id, name, type, last4, balance, synced_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,now())
      ON CONFLICT (external_id) DO UPDATE SET balance=EXCLUDED.balance, synced_at=now(), name=EXCLUDED.name
      RETURNING id, excluded`, [hh, link.id, a.account_id, a.official_name || a.name, a.type, a.mask, bal]);
    ids[a.account_id] = { id: row.id, type: a.type, excluded: row.excluded };
  }
  // transactions (incremental)
  let cursor = link.cursor || undefined, more = true, added = 0, review = 0;
  const guesser = await loadGuesser(hh, await categories(hh)); // guesses from past entries
  while (more) {
    const t = await plaid("/transactions/sync", { access_token: link.access_token, cursor, count: 250 });
    for (const x of [...t.added, ...t.modified]) {
      if (x.pending) continue;
      if (link.from_ym && ymOf(x.date, ms) < link.from_ym) continue; // older than when this bank was linked: skip
      const a = ids[x.account_id];
      if (!a || a.type === "investment" || a.excluded) continue; // accounts turned off in Settings aren't brought in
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

// Months that can still change: open, or not started yet (closed months stay locked)
async function editableMonthsWhere(hh) {
  const closed = (await q(`SELECT ym FROM months WHERE household_id=$1 AND status='closed'`, [hh])).map((r) => r.ym);
  return closed;
}

// Stop bringing in one account, and take its transactions out of every month that isn't closed
export async function excludeAccount(hh, accountId) {
  await q(`UPDATE accounts SET excluded=true WHERE id=$1 AND household_id=$2`, [accountId, hh]);
  const closed = await editableMonthsWhere(hh);
  const orphans = await findOrphanTransfers(hh, accountId, closed);
  const r = await q(`DELETE FROM transactions WHERE household_id=$1 AND account_id=$2 AND (needs_review OR NOT (ym = ANY($3))) RETURNING id`, [hh, accountId, closed]);
  return { removed: r.length, orphans };
}

// Transfers between this account and your other accounts that were set as "Transfers" (not counted)
// because both sides were in the app. With this account gone, the other side may need to count.
async function findOrphanTransfers(hh, accountId, closed) {
  const acc = await q(`SELECT a.id, a.name, a.type, a.last4, l.institution FROM accounts a LEFT JOIN bank_links l ON l.id=a.link_id WHERE a.household_id=$1`, [hh]);
  const me = acc.find((a) => a.id === accountId);
  if (!me) return [];
  const open = (t) => t.needs_review || !closed.includes(t.ym);
  const mine = (await q(`SELECT id, date, amount, ym, needs_review FROM transactions WHERE household_id=$1 AND account_id=$2`, [hh, accountId])).filter(open);
  const others = (await q(`SELECT t.id, t.date, t.amount, t.ym, t.needs_review, t.description, t.category_id, a.name AS account_name, c.kind AS cat_kind
    FROM transactions t JOIN accounts a ON a.id=t.account_id LEFT JOIN categories c ON c.id=t.category_id
    WHERE t.household_id=$1 AND t.account_id<>$2 AND NOT a.excluded`, [hh, accountId])).filter(open);
  const cents = (n) => Math.round(Math.abs(Number(n)) * 100);
  const days = (a, b) => Math.abs(Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) / 86400000;
  const out = new Map();
  // 1) the matching other side: same amount, opposite direction, within 5 days
  for (const m of mine) {
    const hit = others.find((o) => !out.has(o.id) && cents(o.amount) === cents(m.amount) && Math.sign(o.amount) !== Math.sign(m.amount) && days(o.date, m.date) <= 5 && (o.cat_kind === "transfer" || looksLikeMove(o.description)));
    if (hit) out.set(hit.id, hit);
  }
  // 2) anything whose description points at this account ("…to SAV 1234", "Fidelity")
  for (const o of others) {
    if (out.has(o.id) || !(o.cat_kind === "transfer" || looksLikeMove(o.description))) continue;
    if (targetOf(o.description, acc, null)?.id === accountId) out.set(o.id, o);
  }
  return [...out.values()].sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1))
    .map((o) => ({ id: o.id, date: String(o.date).slice(0, 10), description: o.description, amount: Number(o.amount), category_id: o.category_id, cat_kind: o.cat_kind, account_name: o.account_name, to: me.name }));
}

// Bring an account back: turn it on and re-import its transactions for every month that isn't closed
export async function includeAccount(hh, accountId) {
  const a = await one(`SELECT a.*, l.access_token FROM accounts a JOIN bank_links l ON l.id=a.link_id WHERE a.id=$1 AND a.household_id=$2`, [accountId, hh]);
  await q(`UPDATE accounts SET excluded=false WHERE id=$1 AND household_id=$2`, [accountId, hh]);
  if (!a || a.type === "investment") return { added: 0 };
  const closed = await editableMonthsWhere(hh);
  const open = (await q(`SELECT ym FROM months WHERE household_id=$1 AND status='open' ORDER BY ym LIMIT 1`, [hh]))[0]?.ym;
  const today = new Date().toISOString().slice(0, 10);
  const start = `${open || today.slice(0, 7)}-01`;
  const guesser = await loadGuesser(hh, await categories(hh));
  let offset = 0, total = 1, added = 0;
  while (offset < total) {
    const t = await plaid("/transactions/get", { access_token: a.access_token, start_date: start, end_date: today, options: { account_ids: [a.external_id], count: 500, offset } });
    total = t.total_transactions || 0;
    for (const x of t.transactions || []) {
      if (x.pending || closed.includes(String(x.date).slice(0, 7))) continue;
      const r = await addTransaction(hh, {
        external_id: x.transaction_id, account_id: a.id, date: x.date,
        description: x.merchant_name || x.name, amount: -Number(x.amount),
        source: "bank", guesser, bank_category: categoryHint(x.personal_finance_category),
      });
      if (r) added++;
    }
    offset += (t.transactions || []).length;
    if (!(t.transactions || []).length) break;
  }
  return { added };
}
