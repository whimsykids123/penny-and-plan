import { q } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { handleChat } from "@/lib/chat";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const GET = handle(async () => {
  const user = await requireUser();
  const rows = await q(`SELECT role, text, created_at FROM chat_messages WHERE household_id=$1 AND user_id=$2 ORDER BY id DESC LIMIT 40`,
    [user.household_id, user.id]);
  return { items: rows.reverse() };
});
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { text, ym } = await req.json();
  if (!text?.trim()) throw new HttpError(400, "Type a message");
  const r = await handleChat(user, text.trim().slice(0, 1000), ym);
  await q(`INSERT INTO chat_messages (household_id, user_id, role, text) VALUES ($1,$2,'user',$3), ($1,$2,'app',$4)`,
    [user.household_id, user.id, text.trim(), r.reply]);
  return r;
});
