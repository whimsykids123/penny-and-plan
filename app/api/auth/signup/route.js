import bcrypt from "bcryptjs";
import crypto from "crypto";
import { one } from "@/lib/db";
import { createSession, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

export const POST = handle(async (req) => {
  const { name, email, password, householdName, inviteCode } = await req.json();
  if (!name || !email || !password) throw new HttpError(400, "Name, email and password are required");
  if (password.length < 8) throw new HttpError(400, "Password must be at least 8 characters");
  const em = email.trim().toLowerCase();
  if (await one(`SELECT id FROM users WHERE email=$1`, [em])) throw new HttpError(400, "That email already has an account. Sign in instead.");
  let hh;
  if (inviteCode) {
    hh = await one(`SELECT id FROM households WHERE invite_code=$1`, [inviteCode.trim().toUpperCase()]);
    if (!hh) throw new HttpError(400, "That invite code wasn't found");
  } else {
    const code = crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
    hh = await one(`INSERT INTO households (name, invite_code) VALUES ($1,$2) RETURNING id`,
      [householdName?.trim() || `${name.trim().split(" ")[0]}'s Household`, code]);
  }
  const hash = await bcrypt.hash(password, 10);
  const u = await one(`INSERT INTO users (household_id, email, name, password_hash) VALUES ($1,$2,$3,$4) RETURNING id`,
    [hh.id, em, name.trim(), hash]);
  await createSession(u.id);
  return { ok: true };
});
