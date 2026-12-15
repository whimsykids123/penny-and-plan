import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

// Every account and card: linked ones and ones added for statement uploads
export const GET = handle(async () => {
  const user = await requireUser();
  return { accounts: await q(`SELECT a.id, a.name, a.type, a.last4, l.institution, (a.link_id IS NOT NULL) AS linked
    FROM accounts a LEFT JOIN bank_links l ON l.id=a.link_id WHERE a.household_id=$1 ORDER BY l.institution NULLS LAST, a.name`, [user.household_id]) };
});

// A card or account that isn't linked (its transactions come from statement uploads)
export const POST = handle(async (req) => {
  const user = await requireUser();
  const b = await req.json();
  const name = String(b.name || "").trim().slice(0, 80);
  const last4 = String(b.last4 || "").replace(/\D/g, "").slice(-4) || null;
  if (!name) throw new HttpError(400, "Give the card or account a name");
  const same = await one(`SELECT id, name, last4 FROM accounts WHERE household_id=$1 AND link_id IS NULL AND lower(name)=lower($2) AND last4 IS NOT DISTINCT FROM $3`, [user.household_id, name, last4]);
  if (same) return same;
  return one(`INSERT INTO accounts (household_id, name, type, last4) VALUES ($1,$2,$3,$4) RETURNING id, name, last4`, [user.household_id, name, b.credit ? "credit" : "depository", last4]);
});
