// Category guessing — pure logic, shared by the server and the screens.
// A description is boiled down to its meaningful words (the "key") so
// "POS DEBIT TRADER JOE'S #552 LAKEWOOD NJ" and "Trader Joes" look alike.
const NOISE = new Set(("pos debit credit card purchase checkcard check visa mastercard mc amex payment pmt recurring online web www com net inc llc co corp ltd the of and at for to "
  + "sq tst sp pp paypal ach withdrawal deposit dbt crd pur auth id ref trace store usa us "
  + "al ak az ar ca ct de fl ga hi ia il ks ky la ma md mi mn mo ms mt nc nd ne nh nj nm nv ny oh ok pa ri sc sd tn tx ut va vt wa wi wv wy").split(" "));

// common bank shorthand → the real name
const ALIAS = {
  zpass: "ezpass",
  amzn: "amazon", amz: "amazon", amazoncom: "amazon", mktp: "amazon", mktplace: "amazon", amazonmktplace: "amazon", amazonmarketplace: "amazon",
  wm: "walmart", wmt: "walmart", walmartcom: "walmart", tgt: "target", targetcom: "target",
  fid: "fidelity", fidelty: "fidelity", nflx: "netflix", apl: "apple", sbux: "starbucks", dnkn: "dunkin",
  goog: "google", googl: "google", msft: "microsoft", whse: "costco", wholefds: "wholefoods", wfm: "wholefoods",
};
// Spellings of the same name made alike first: "E-ZPass" / "EZ Pass" / "Easy Pass" → "ezpass", "T-Mobile" → "tmobile",
// "Amazon.com" / "Target.com" → "amazon" / "target"
export const normalize = (d) => String(d || "").toLowerCase()
  .replace(/\b(?:e[\s-]*z|easy)[\s-]*pass\b/g, "ezpass")
  .replace(/\b([a-z])-(?=[a-z])/g, "$1")
  .replace(/['’`]/g, "")
  .replace(/\.(com|net|org)\b/g, "");
// words with digits mixed in are order/store codes ("US*2K3AB1", "#552") — dropped
const words = (d) => normalize(d).split(/[^a-z0-9]+/).filter((w) => w && !/\d/.test(w));
export function tokens(desc) {
  const all = words(desc).filter((w) => w.length > 1).map((w) => ALIAS[w] || w);
  return pickGood(all);
}
function pickGood(all) {
  all = [...new Set(all)];
  const good = all.filter((w) => !NOISE.has(w));
  return (good.length ? good : all).slice(0, 4);
}
export const descKey = (desc) => tokens(desc).slice(0, 3).join(" ");

// one letter off (typo or bank shortening) for longer words: "fidelty" ~ "fidelity"
function oneOff(x, y) {
  if (x.length < 5 || y.length < 5 || Math.abs(x.length - y.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; }
  }
  return miss + (x.length - i) + (y.length - j) <= 1;
}
const near = (x, y) => x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))) || oneOff(x, y);

// 0..1 — how alike two descriptions are (first word, usually the merchant, counts double)
export function similarity(a, b) {
  if (!a.length || !b.length) return 0;
  if (a.join(" ") === b.join(" ")) return 1;
  // same name written with or without spaces: "Shop Rite" ~ "ShopRite", "Wal Mart" ~ "Walmart"
  const sa = a.join(""), sb = b.join("");
  const fa = a.slice(0, 2).join(""), fb = b.slice(0, 2).join("");
  if (sa.length >= 5 && sb.length >= 5 && (sa === sb || fa === b[0] || fb === a[0] || fa === fb)) return 0.95;
  let hit = 0, total = 0;
  a.forEach((w, i) => { const wt = i === 0 ? 2 : 1; total += wt; if (b.some((x) => near(w, x))) hit += wt; });
  let hitB = 0, totalB = 0;
  b.forEach((w, i) => { const wt = i === 0 ? 2 : 1; totalB += wt; if (a.some((x) => near(w, x))) hitB += wt; });
  const s = Math.min(hit / total, hitB / totalB) * 0.5 + Math.max(hit / total, hitB / totalB) * 0.5;
  return near(a[0], b[0]) ? Math.max(s, 0.7) : s * 0.8;
}

const KEYWORDS = [
  [/grocer|supermarket|shoprite|stop ?& ?shop|whole foods|trader joe|aldi|kroger|costco|wegmans|food lion|publix|safeway|acme|bingo|evergreen|seasons|gourmet glatt|kosher/i, ["Groceries", "Groceries & Food", "Food"]],
  [/restaurant|dining|cafe|coffee|starbucks|dunkin|pizza|grubhub|doordash|uber ?eats|mcdonald|chipotle|bar & grill|deli|sushi|bagel|bakery|burger|grill/i, ["Dining Out", "Restaurants", "Dining", "Eating Out"]],
  [/fuel|gas station|shell|exxon|mobil|sunoco|bp |chevron|wawa|quickchek|quick chek|speedway|citgo|gulf|valero/i, ["Gas", "Fuel", "Gas & Fuel", "Car"]],
  [/electric|pseg|con ?ed|water|sewer|utility|utilities|gas & electric|jcp&l|njng|nj natural/i, ["Utilities"]],
  [/verizon|t-mobile|at&t|comcast|xfinity|optimum|spectrum|phone|internet|wireless/i, ["Phone & Internet", "Phone", "Internet", "Utilities"]],
  [/netflix|spotify|hulu|disney|apple\.com|itunes|youtube|audible|subscription|icloud|prime video/i, ["Subscriptions", "Entertainment"]],
  [/insurance|geico|progressive|allstate|state farm|liberty mutual/i, ["Car Insurance", "Insurance"]],
  [/pharmacy|cvs|walgreens|rite aid|doctor|medical|dental|health|pediatric|urgent care|hospital|optical/i, ["Health", "Medical"]],
  [/e[\s-]*z[\s-]*pass|easy ?pass/i, ["E-ZPass", "EZPass", "EZ Pass", "Easy Pass", "Tolls", "Toll"]],
  [/uber|lyft|parking|toll|e-?zpass|nj transit|mta|transit|train|bus /i, ["Transportation", "Travel", "Car"]],
  [/amazon|target|walmart|shopping|clothing|apparel|old navy|gap|zara|h&m|marshalls|tj ?maxx|kohls|macys|nordstrom/i, ["Clothing", "Shopping", "Household"]],
  [/home depot|lowes|ikea|bed bath|hardware|homegoods|cleaning/i, ["Household", "Home", "Shopping"]],
  [/tuition|school|daycare|day care|camp|babysit|yeshiva/i, ["Tuition", "School", "Childcare", "Kids"]],
  [/rent|mortgage|landlord/i, ["Rent / Mortgage", "Rent", "Mortgage", "Housing"]],
  [/payment thank you|autopay payment|online payment|card payment|transfer to|transfer from|online transfer|epay/i, ["Transfers"]],
  [/payroll|direct dep|salary|paycheck/i, ["Paycheck", "Salary", "Income"]],
  [/charity|donation|tzedakah|church|synagogue|shul|maaser/i, ["Giving", "Charity", "Maaser", "Tzedakah"]],
];

// history: [{ description, category_id, amount, date, auto }]  — past entries, newest first
// rules:   [{ key, category_id, hits, updated_at }]            — categories the user picked by hand
// Returns { category_id, why: "learned" | "history" | "keyword", confidence } or null.
export function makeGuesser({ history = [], rules = [], categories = [] }) {
  const live = new Set(categories.map((c) => c.id));
  const ruleMap = new Map(rules.filter((r) => live.has(r.category_id)).map((r) => [r.key, r]));
  const ruleToks = [...ruleMap.values()].map((r) => ({ ...r, t: r.key.split(" ").map((w) => ALIAS[w] || w) }));
  for (const r of ruleToks) { const k = r.t.slice(0, 3).join(" "); if (!ruleMap.has(k)) ruleMap.set(k, r); }
  const now = Date.now();
  const hist = history.filter((h) => live.has(h.category_id)).map((h) => ({
    t: tokens(h.description), cat: h.category_id, amt: Number(h.amount) || 0, auto: !!h.auto,
    age: Math.max(0, (now - new Date(String(h.date).slice(0, 10) + "T12:00:00").getTime()) / 864e5),
  }));

  return function guess(description, bankCategory, amount) {
    const t = tokens(description);
    const amt = Number(amount) || 0;
    if (t.length) {
      // 1. Exactly what the user picked last time for this merchant
      const exact = ruleMap.get(t.slice(0, 3).join(" "));
      if (exact) return { category_id: exact.category_id, why: "learned", confidence: 1 };

      // 1b. A category named after the merchant: "Amazon" → Amazon, "Fidelity" → Fidelity
      const named = nameMatch(description, categories, amt);
      if (named) return { category_id: named.id, why: "name", confidence: 0.95 };

      // 2. Vote across past entries: closer wording, more recent, same direction and similar amount count more
      const votes = new Map();
      const add = (cat, w) => votes.set(cat, (votes.get(cat) || 0) + w);
      for (const r of ruleToks) {
        const s = similarity(t, r.t);
        if (s >= 0.7) add(r.category_id, s * s * 3 * Math.min(2, 1 + (r.hits || 1) / 5));
      }
      for (const h of hist) {
        const s = similarity(t, h.t);
        if (s < 0.6) continue;
        let w = s * s * Math.pow(0.5, h.age / 240);          // recent entries count more
        if (h.auto) w *= 0.35;                                // our own guesses count far less than the user's picks
        if (amt && h.amt && Math.sign(amt) !== Math.sign(h.amt)) w *= 0.25; // refund vs purchase
        else if (amt && h.amt) { const ratio = Math.min(Math.abs(amt), Math.abs(h.amt)) / Math.max(Math.abs(amt), Math.abs(h.amt)); w *= 0.75 + 0.5 * ratio; }
        add(h.cat, w);
      }
      if (votes.size) {
        const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
        const [cat, top] = ranked[0];
        const total = ranked.reduce((s, [, v]) => s + v, 0);
        if (top >= 0.3) return { category_id: cat, why: "history", confidence: Math.round((top / total) * 100) / 100 };
      }
    }
    // 3. Common-sense keywords, matched to whatever this household calls its categories
    const text = `${description} ${bankCategory || ""}`;
    const pool = categories.filter((c) => !amt || (amt > 0) === (c.kind === "income") || /transfer/i.test(c.name));
    for (const [re, names] of KEYWORDS) {
      if (!re.test(text)) continue;
      for (const n of names) {
        const hit = pool.find((c) => c.name.toLowerCase() === n.toLowerCase()) || pool.find((c) => c.name.toLowerCase().includes(n.toLowerCase()));
        if (hit) return { category_id: hit.id, why: "keyword", confidence: 0.5 };
      }
    }
    return null;
  };
}

// The category whose name appears in the description (longest name wins). Generic words don't count.
const GENERIC = new Set("cash other misc miscellaneous everyday general expenses expense income spending fund savings bills bill personal".split(" "));
export function nameMatch(description, categories, amt) {
  const list = words(description).map((w) => ALIAS[w] || w);
  const have = new Set([...list, ...list.slice(1).map((w, i) => list[i] + w)].map((w) => ALIAS[w] || w));
  const fits = (c) => !amt || c.kind === "transfer" || (amt > 0) === (c.kind === "income");
  let best = null, bestLen = 0, bestFit = false;
  for (const c of categories) {
    const nw = words(c.name).map((w) => ALIAS[w] || w).filter((w) => w.length >= 3 && !GENERIC.has(w) && !NOISE.has(w));
    if (!nw.length || !(nw.every((w) => have.has(w)) || (nw.length > 1 && have.has(nw.join(""))))) continue;
    const len = nw.join("").length, fit = fits(c);
    if ((fit && !bestFit) || (fit === bestFit && len > bestLen)) { best = c; bestLen = len; bestFit = fit; }
  }
  return best;
}
