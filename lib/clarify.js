// Free "clarify" commands for a statement being reviewed (no AI needed)
const low = (s) => String(s || "").toLowerCase().trim();

export function findCategory(categories, name) {
  const n = low(name).replace(/\b(the|my|category|budget)\b/g, "").trim();
  if (!n) return null;
  return categories.find((c) => low(c.name) === n) || categories.find((c) => low(c.name).startsWith(n)) ||
    categories.find((c) => low(c.name).includes(n)) || categories.find((c) => n.includes(low(c.name))) || null;
}

function matchRows(rows, term) {
  const t = low(term).replace(/^(the|my)\s+/, "").replace(/\s+(one|charge|line|purchase|payment)s?$/, "");
  const amt = t.match(/\$?(\d+(?:\.\d{1,2})?)/);
  let hits = rows.map((r, i) => i).filter((i) => low(rows[i].description).includes(t) && t.length > 1);
  if (!hits.length) hits = rows.map((r, i) => i).filter((i) => { const w = low(rows[i].description).split(/\s+/)[0]; return w.length > 3 && t.includes(w); });
  if (!hits.length && amt) hits = rows.map((r, i) => i).filter((i) => Math.abs(Number(rows[i].amount) - Number(amt[1])) < 0.01);
  return hits;
}

export function applyClarify(text, rows, categories) {
  const t = text.trim().replace(/[.!]+$/, "");
  let m;
  const out = rows.map((r) => ({ ...r }));
  const names = (hits) => hits.map((i) => out[i].description).slice(0, 3).join(", ");

  if ((m = t.match(/^(?:split|divide)\s+(?:the\s+)?(.+?)\s+\$?([\d.]+)\s+(?:to|for|in|on|as)?\s*(.+?)\s*(?:and|,)\s*\$?([\d.]+)\s+(?:to|for|in|on|as)?\s*(.+)$/i))) {
    const hits = matchRows(out, m[1]);
    if (!hits.length) return { rows, msg: `I couldn't find "${m[1]}" on this statement.` };
    const i = hits[0], r = out[i];
    const c1 = findCategory(categories, m[3]), c2 = findCategory(categories, m[5]);
    const a = { ...r, amount: m[2], category_id: c1 ? String(c1.id) : "", note: r.note };
    const b = { ...r, amount: m[4], category_id: c2 ? String(c2.id) : "", note: r.note };
    out.splice(i, 1, a, b);
    return { rows: out, msg: `Split ${r.description} into $${m[2]}${c1 ? ` ${c1.name}` : ""} and $${m[4]}${c2 ? ` ${c2.name}` : ""}.` };
  }
  if ((m = t.match(/^(?:remove|skip|delete|ignore|exclude|don'?t (?:add|include|count))\s+(.+)$/i))) {
    const hits = matchRows(out, m[1]);
    if (!hits.length) return { rows, msg: `I couldn't find "${m[1]}".` };
    hits.forEach((i) => (out[i].include = false));
    return { rows: out, msg: `Left out ${names(hits)}.` };
  }
  if ((m = t.match(/^rename\s+(.+?)\s+to\s+(.+)$/i))) {
    const hits = matchRows(out, m[1]);
    if (!hits.length) return { rows, msg: `I couldn't find "${m[1]}".` };
    hits.forEach((i) => (out[i].description = m[2]));
    return { rows: out, msg: `Renamed to ${m[2]}.` };
  }
  if ((m = t.match(/^(?:note|for)\s+(.+?)\s*[:\-–]\s*(.+)$/i))) {
    const hits = matchRows(out, m[1]);
    if (!hits.length) return { rows, msg: `I couldn't find "${m[1]}".` };
    hits.forEach((i) => (out[i].note = m[2]));
    return { rows: out, msg: `Added a note to ${names(hits)}.` };
  }
  if ((m = t.match(/^(.+?)\s+(?:is|was|were)\s+(?:a\s+|an\s+)?(refund|income|deposit|money in|return|credit)$/i))) {
    const hits = matchRows(out, m[1]);
    if (!hits.length) return { rows, msg: `I couldn't find "${m[1]}".` };
    hits.forEach((i) => (out[i].dir = "in"));
    return { rows: out, msg: `Marked ${names(hits)} as money in.` };
  }
  if ((m = t.match(/^(?:put\s+|move\s+)?(?:all\s+)?(.+?)\s+(?:is|are|was|were|goes|go|should be|belongs?|into|in|under|as|to)\s+(?:in\s+|under\s+|to\s+|into\s+)?(?:a\s+|an\s+|for\s+)?(.+?)(?:\s+category)?$/i))) {
    const hits = matchRows(out, m[1]);
    if (hits.length) {
      const c = findCategory(categories, m[2]);
      if (c) { hits.forEach((i) => (out[i].category_id = String(c.id))); return { rows: out, msg: `Put ${names(hits)} in ${c.name}.` }; }
      hits.forEach((i) => (out[i].note = t));
      return { rows: out, msg: `Added your note to ${names(hits)}. (No category called "${m[2]}" — pick one on the line or add it in Settings.)` };
    }
  }
  // any line mentioned? keep the words as a note on it
  const any = out.map((r, i) => i).filter((i) => { const w = low(out[i].description).split(/\s+/)[0]; return w.length > 3 && low(t).includes(w); });
  if (any.length) { any.forEach((i) => (out[i].note = t)); return { rows: out, msg: `Added your note to ${names(any)}.` }; }
  return { rows, msg: null };
}

export const CLARIFY_EXAMPLES = [
  "Amazon was gifts",
  "Costco goes in groceries",
  "split Target 40 groceries and 25 clothing",
  "skip the Netflix charge",
  "Venmo was a refund",
  "note Shell: road trip gas",
];
