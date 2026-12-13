import bcrypt from "bcryptjs";
import { one } from "@/lib/db";
import { createSession, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

export const POST = handle(async (req) => {
  const { email, password } = await req.json();
  const u = await one(`SELECT id, password_hash FROM users WHERE email=$1`, [String(email || "").trim().toLowerCase()]);
  if (!u || !(await bcrypt.compare(password || "", u.password_hash))) throw new HttpError(401, "Email or password is incorrect");
  await createSession(u.id);
  return { ok: true };
});
