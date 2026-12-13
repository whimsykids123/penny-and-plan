import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { categories } from "@/lib/budget";
export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const user = await requireUser();
  return { items: await categories(user.household_id) };
});
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { name, grp, kind } = await req.json();
  if (!name?.trim()) throw new HttpError(400, "Name is required");
  return one(`INSERT INTO categories (household_id, name, grp, kind, sort) VALUES ($1,$2,$3,$4,999) RETURNING *`,
    [user.household_id, name.trim(), grp?.trim() || "Everyday", kind === "income" ? "income" : "expense"]);
});
export const PATCH = handle(async (req) => {
  const user = await requireUser();
  const { id, name, grp, archived } = await req.json();
  await q(`UPDATE categories SET name=COALESCE($1,name), grp=COALESCE($2,grp), archived=COALESCE($3,archived) WHERE id=$4 AND household_id=$5`,
    [name ?? null, grp ?? null, archived ?? null, id, user.household_id]);
  return { ok: true };
});
