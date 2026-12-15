// Money moving between your own accounts. Rule: count it once.
//  - Paying a card / moving money to another account that's ALSO in the app → the payment is a transfer (not counted);
//    the purchases on that card are what count.
//  - Paying a card whose purchases are NOT in the app → the payment itself is the spending.
const MOVE = /\b(transfer|xfer|trnsfr|payment thank you|thank you|payment received|autopay|auto pay|auto-pay|e-?pay(?:ment)?|ach pmt|pymt|online (?:pmt|payment)|mobile (?:pmt|payment)|crd pmt|card payment|cc payment|credit card|payment to|pmt to|to savings|from savings|to checking|from checking)\b/i;
const CARDISH = /\b(card|amex|american express|discover|capital one|citi|chase|barclays?|synchrony|credit|visa|mastercard|apple card)\b/i;
const days = (a, b) => Math.abs(Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) / 86400000;
const cents = (n) => Math.round(Math.abs(Number(n)) * 100);

export const looksLikeMove = (desc) => MOVE.test(String(desc || ""));

// which of your accounts a description points at ("CHASE CREDIT CRD AUTOPAY ...4417", "Payment to Amex")
export function targetOf(desc, accounts, fromId) {
  const d = String(desc || "").toLowerCase();
  const others = accounts.filter((a) => a.id !== fromId);
  const byLast4 = others.filter((a) => a.last4 && new RegExp(`\\b\\d*${a.last4}\\b`).test(d));
  if (byLast4.length === 1) return byLast4[0];
  const words = (a) => `${a.institution || ""} ${a.name}`.toLowerCase().replace(/[•\d]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["card", "account", "checking", "savings", "credit", "the", "bank"].includes(w));
  const byName = others.filter((a) => words(a).some((w) => d.includes(w)));
  if (byName.length === 1) return byName[0];
  if (byName.length > 1 && /card|credit|crd/.test(d)) return byName.find((a) => a.type === "credit") || null;
  return null;
}

// txs: open transactions with { id, date, amount, description, account_id, account_name, category_id, cat_kind, transfer_ok }
export function findTransferIssues(txs, accounts, transfersCatId) {
  const out = [], used = new Set();
  const isT = (t) => t.cat_kind === "transfer";
  // 1) both sides are in the app: money out of one account, same money into another
  const outs = txs.filter((t) => Number(t.amount) < 0 && t.account_id);
  const ins = txs.filter((t) => Number(t.amount) > 0 && t.account_id);
  for (const o of outs) {
    if (used.has(o.id)) continue;
    const m = ins.find((i) => !used.has(i.id) && i.account_id !== o.account_id && cents(i.amount) === cents(o.amount) && days(i.date, o.date) <= 5 && (looksLikeMove(o.description) || looksLikeMove(i.description)));
    if (!m) continue;
    used.add(o.id); used.add(m.id);
    if (isT(o) && isT(m)) continue; // already not counted
    out.push({ kind: "pair", ids: [o.id, m.id].filter((id) => !isT(id === o.id ? o : m)), out: o, in: m,
      text: `${o.account_name || "One account"} → ${m.account_name || "another account"}. Both sides are in the app, so neither should count as spending or income.`, fix: "transfer" });
  }
  // 2) a payment to another account of yours
  for (const t of outs) {
    if (used.has(t.id) || t.transfer_ok || !looksLikeMove(t.description)) continue;
    const target = targetOf(t.description, accounts, t.account_id);
    const cardPay = !target && CARDISH.test(t.description);
    if (!target && !cardPay) continue;
    const booked = target && txs.some((x) => x.account_id === target.id && x.id !== t.id && Number(x.amount) < 0 && days(x.date, t.date) <= 45);
    if (booked && !isT(t)) {
      out.push({ kind: "counted", ids: [t.id], tx: t, target: target.name,
        text: `${target.name}'s purchases are already in the app, so this payment would count the same money twice.`, fix: "transfer" });
    } else if (!booked && isT(t)) {
      out.push({ kind: "missing", ids: [t.id], tx: t, target: target?.name || null,
        text: `${target ? `${target.name}'s` : "That card's"} purchases aren't in the app, so this payment is the only record of that spending — but it's set as a transfer and isn't counted.`, fix: "spend" });
    }
  }
  return out;
}
