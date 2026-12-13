import { one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { syncLink } from "../sync/lib";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { accessToken, enrollment } = await req.json();
  if (!accessToken) throw new HttpError(400, "Missing bank token");
  const link = await one(`INSERT INTO bank_links (household_id, enrollment_id, access_token, institution) VALUES ($1,$2,$3,$4) RETURNING *`,
    [user.household_id, enrollment?.id || null, accessToken, enrollment?.institution?.name || "Bank"]);
  return syncLink(user.household_id, link);
});
