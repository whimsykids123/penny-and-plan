import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { alertOwner } from "@/lib/notify";
export const dynamic = "force-dynamic";

// Every request is kept in the app, so nothing gets lost even if the email doesn't go out
export const GET = handle(async () => {
  const user = await requireUser();
  return { items: await q(`SELECT id, kind, section, message, emailed, created_at FROM support_requests WHERE user_id=$1 ORDER BY id DESC LIMIT 20`, [user.id]) };
});

export const POST = handle(async (req) => {
  const user = await requireUser();
  const b = await req.json();
  const message = String(b.message || "").trim().slice(0, 4000);
  if (!message) throw new HttpError(400, "Type your request first");
  const row = await one(`INSERT INTO support_requests (household_id, user_id, kind, section, message) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [user.household_id, user.id, String(b.kind || "").slice(0, 40), String(b.section || "").slice(0, 80), message]);
  // ping the owner's phone right away
  await alertOwner(`Penny & Plan: ${b.kind || "Request"}${b.section ? ` (${b.section})` : ""}`, `${message}\n\nFrom: ${user.name} (${user.email})`);
  return { id: row.id };
});

// Marks a request as emailed once it went out
export const PATCH = handle(async (req) => {
  const user = await requireUser();
  const b = await req.json();
  await q(`UPDATE support_requests SET emailed=true WHERE id=$1 AND user_id=$2`, [Number(b.id), user.id]);
  return { ok: true };
});
