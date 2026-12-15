// Duplicate finding — pure logic. A statement line and a bank-feed line are the
// same purchase when the amount matches to the cent and the dates are close
// (banks often post a day or few after the statement date).
import { similarity, tokens } from "./guess-core";

const days = (a, b) => Math.abs(Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) / 86400000;
const cents = (n) => Math.round(Number(n) * 100);

// How sure we are that `row` (not from the bank) is the same as existing `t`; 0 = not a match
export function matchScore(row, t) {
  if (cents(row.amount) !== cents(t.amount)) return 0;
  if (t.source === "cash" || row.source === "cash") return 0;
  const d = days(row.date, t.date);
  const sim = similarity(tokens(row.description), tokens(t.description));
  if (t.source === "bank") { if (d > 4) return 0; return 1 + sim + (d === 0 ? 0.5 : d <= 1 ? 0.3 : 0.1); }
  // statement/hand entry against another statement/hand entry: same day and alike
  if (d > 0 || sim < 0.5) return 0;
  return 1 + sim;
}

export function bestMatch(row, pool, used) {
  let best = null, top = 0;
  for (const t of pool) {
    if (used && used.has(t.id)) continue;
    const s = matchScore(row, t);
    if (s > top) { top = s; best = t; }
  }
  return best;
}

// Pairs already saved: keep the bank-feed copy (or the first one entered), remove the other
export function findPairs(txs) {
  const used = new Set(), pairs = [];
  const bank = txs.filter((t) => t.source === "bank");
  const other = txs.filter((t) => t.source !== "bank" && t.source !== "cash").sort((a, b) => a.id - b.id);
  for (const t of other) {
    const m = bestMatch(t, bank, used);
    if (m) { used.add(m.id); used.add(t.id); pairs.push({ keep: m, remove: t }); }
  }
  for (const t of other) {
    if (used.has(t.id)) continue;
    const earlier = other.filter((o) => o.id < t.id && !used.has(o.id));
    const m = bestMatch(t, earlier, null);
    if (m) { used.add(t.id); pairs.push({ keep: m, remove: t }); }
  }
  return pairs;
}
