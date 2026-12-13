// Plaid bank connection (uses the owner's Plaid keys from Vercel env vars)
const ENV = process.env.PLAID_ENV || "production";

export function plaidReady() {
  return !!(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET);
}

export async function plaid(path, body) {
  const r = await fetch(`https://${ENV}.plaid.com${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: process.env.PLAID_CLIENT_ID, secret: process.env.PLAID_SECRET, ...body }),
    cache: "no-store",
  });
  const data = await r.json();
  if (!r.ok) {
    const e = new Error(data.display_message || data.error_message || data.error_code || "Bank connection error");
    e.code = data.error_code;
    throw e;
  }
  return data;
}

// Turn Plaid's category into words our category guesser understands
export function categoryHint(pfc) {
  const d = (pfc?.detailed || "").toUpperCase();
  const p = (pfc?.primary || "").toUpperCase();
  if (d.includes("GROCERIES")) return "groceries";
  if (d.includes("RESTAURANT") || d.includes("FAST_FOOD") || d.includes("COFFEE") || d.includes("FOOD_AND_DRINK")) return "restaurant dining";
  if (d.includes("GAS")) return "gas station fuel";
  if (d.includes("TELEPHONE") || d.includes("INTERNET")) return "phone internet";
  if (p === "RENT_AND_UTILITIES" && d.includes("RENT")) return "rent";
  if (p === "RENT_AND_UTILITIES") return "utilities";
  if (d.includes("INSURANCE")) return "insurance";
  if (p === "MEDICAL") return "health medical pharmacy";
  if (d.includes("CLOTHING")) return "clothing";
  if (p === "TRANSFER_IN" || p === "TRANSFER_OUT" || d.includes("CREDIT_CARD_PAYMENT")) return "transfer to";
  if (p === "INCOME") return "payroll";
  if (d.includes("DONATIONS") || d.includes("CHARIT")) return "donation charity";
  return pfc?.detailed || "";
}
