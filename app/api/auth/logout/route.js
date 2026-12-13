import { clearSession, handle } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const POST = handle(async () => { clearSession(); return { ok: true }; });
