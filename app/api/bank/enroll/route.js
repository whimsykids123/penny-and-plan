import { one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { plaid } from "@/lib/plaid";
import { syncLink } from "../sync/lib";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { public_token, institution } = await req.json();
  if (!public_token) throw new HttpError(400, "Missing bank token");
  const t = await plaid("/item/public_token/exchange", { public_token });
  const link = await one(`INSERT INTO bank_links (household_id, enrollment_id, access_token, institution) VALUES ($1,$2,$3,$4) RETURNING *`,
    [user.household_id, t.item_id, t.access_token, institution || "Bank"]);
  try { return await syncLink(user.household_id, link); }
  catch (e) { return { added: 0, review: 0, note: "Connected. Transactions will appear in a minute — tap Sync now in Settings." }; }
});
