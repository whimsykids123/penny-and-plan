import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import crypto from "crypto";
import { one } from "./db";

const COOKIE = "pp_session";
function secret() {
  const s = process.env.SESSION_SECRET || "dev-secret-change-me-dev-secret-change-me";
  return new TextEncoder().encode(s);
}

export async function createSession(userId) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("60d")
    .sign(secret());
  cookies().set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: 60 * 60 * 24 * 60,
  });
}

export function clearSession() {
  cookies().set(COOKIE, "", { path: "/", maxAge: 0 });
}

export async function currentUser() {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return await one(
      `SELECT u.id, u.name, u.email, u.theme, u.prefs, u.household_id, h.name AS household_name, h.month_start,
              h.invite_code, h.budget_style, h.setup_done, (h.ai_key IS NOT NULL) AS has_ai
       FROM users u JOIN households h ON h.id = u.household_id WHERE u.id = $1`,
      [payload.uid]
    );
  } catch {
    return null;
  }
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function requireUser() {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Please sign in");
  return u;
}

export function handle(fn) {
  return async (req, ctx) => {
    try {
      const out = await fn(req, ctx);
      return Response.json(out ?? { ok: true });
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      return Response.json({ error: e.message || "Something went wrong" }, { status });
    }
  };
}

// Encrypt a user's own AI key at rest
function key32() {
  return crypto.createHash("sha256").update(process.env.SESSION_SECRET || "dev-secret").digest();
}
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key32(), iv);
  const enc = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
export function decrypt(blob) {
  const [iv, tag, enc] = blob.split(".").map((s) => Buffer.from(s, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", key32(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}
