// Read which card or account a statement is for: the last 4 digits and the bank's name
const BANKS = [["chase", "Chase"], ["american express", "Amex"], ["amex", "Amex"], ["citi", "Citi"], ["capital one", "Capital One"], ["discover", "Discover"],
  ["bank of america", "Bank of America"], ["wells fargo", "Wells Fargo"], ["td bank", "TD Bank"], ["pnc", "PNC"], ["synchrony", "Synchrony"], ["barclays", "Barclays"],
  ["us bank", "US Bank"], ["santander", "Santander"], ["valley", "Valley"], ["fidelity", "Fidelity"], ["apple card", "Apple Card"], ["navy federal", "Navy Federal"]];

export function readAccount(text) {
  const t = String(text || "").slice(0, 6000); // the top of the statement holds the account info
  const pats = [
    /(?:ending\s+in|ending)\s*[:#]?\s*(?:\d-)?(\d{4,5})\b/i,
    /(?:account|acct|card)\s*(?:number|no\.?|#)?\s*[:#]?\s*(?:[x*•·.\-\s]|\d){0,16}?[x*•·]{2,}[\s\-]*(\d{4})\b/i,
    /[x*•·]{4,}[\s\-]*(\d{4})\b/i,
    /(?:account|acct)\s*(?:number|no\.?|#)\s*[:#]?\s*\d{4,}(\d{4})\b/i,
  ];
  let last4 = null;
  for (const p of pats) { const m = t.match(p); if (m) { last4 = m[1].slice(-4); break; } }
  const low = t.toLowerCase();
  const bank = BANKS.find(([k]) => low.includes(k))?.[1] || null;
  const credit = /credit card|card ?member|minimum payment|credit limit/i.test(t);
  return { last4, bank, credit };
}

// best existing account for what we read; null if we can't tell
export function matchAccount(read, accounts) {
  if (!read.last4) return null;
  const hits = accounts.filter((a) => a.last4 === read.last4);
  if (hits.length === 1) return hits[0];
  if (hits.length > 1 && read.bank) return hits.find((a) => `${a.institution || ""} ${a.name}`.toLowerCase().includes(read.bank.toLowerCase())) || hits[0];
  return hits[0] || null;
}
