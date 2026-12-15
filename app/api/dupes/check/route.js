import { q } from "@/lib/db";
import { requireUser, handle } from "@/lib/auth";
import { bestMatch } from "@/lib/dupes";
import { looksLikeMove, targetOf } from "@/lib/transfers";
export const dynamic = "force-dynamic";

// Before a statement is saved: which lines are already in the app (from the bank feed or an earlier upload)?
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { rows, uploadAccounts = [] } = await req.json();
  if (!Array.isArray(rows) || !rows.length) return { matches: [] };
  const dates = rows.map((r) => r.date).filter(Boolean).sort();
  const pool = await q(`SELECT t.id, t.date, t.description, t.amount, t.source, t.account_id, a.name AS account_name FROM transactions t
    LEFT JOIN accounts a ON a.id=t.account_id
    WHERE t.household_id=$1 AND t.date BETWEEN ($2::date - 45) AND ($3::date + 5)`, [user.household_id, dates[0], dates[dates.length - 1]]);
  const used = new Set();
  const accounts = await q(`SELECT a.id, a.name, a.type, a.last4, l.institution FROM accounts a LEFT JOIN bank_links l ON l.id=a.link_id WHERE a.household_id=$1`, [user.household_id]);
  const tc = await q(`SELECT id FROM categories WHERE household_id=$1 AND kind='transfer' AND NOT archived ORDER BY id LIMIT 1`, [user.household_id]);
  // payments between your own accounts: count once
  const transfers = rows.map((r) => {
    if (!looksLikeMove(r.description)) return null;
    if (Number(r.amount) > 0) return { booked: true, target: null, in: true }; // a payment received on a card isn't income
    const target = targetOf(r.description, accounts, Number(r.account_id) || null);
    const cardish = /\b(card|amex|american express|discover|capital one|citi|chase|barclays?|synchrony|credit)\b/i.test(r.description);
    if (!target && !cardish) return null;
    const booked = !!target && (uploadAccounts.map(Number).includes(target.id) || pool.some((t) => t.account_id === target.id && Number(t.amount) < 0));
    return { booked, target: target?.name || null };
  });
  const matches = rows.map((r) => {
    const m = bestMatch({ ...r, source: "photo" }, pool, used);
    if (!m) return null;
    used.add(m.id);
    return { id: m.id, date: m.date, description: m.description, source: m.source, account_name: m.account_name };
  });
  return { matches, transfers, transferCat: tc[0]?.id || null };
});
