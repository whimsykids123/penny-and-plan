import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

const KINDS = {
  goals: ["name", "target", "saved", "due", "category_id", "link_from"],
  bills: ["name", "amount", "due_day", "autopay"],
  debts: ["name", "balance", "start_balance", "rate", "min_payment"],
};
function kindOf(params) {
  const k = params.kind;
  if (!KINDS[k]) throw new HttpError(404, "Unknown list");
  return k;
}
export const GET = handle(async (req, { params }) => {
  const user = await requireUser();
  const k = kindOf(params);
  const order = k === "bills" ? "due_day, id" : "id";
  if (k === "goals") {
    // A goal linked to a budget line (e.g. "Fidelity") also counts every transaction on that line since it was linked
    return { items: await q(`SELECT g.*, c.name AS category_name,
        COALESCE((SELECT -SUM(t.amount) FROM transactions t WHERE t.household_id=g.household_id AND t.category_id=g.category_id
          AND t.date >= g.link_from AND NOT t.needs_review), 0) AS linked
      FROM goals g LEFT JOIN categories c ON c.id=g.category_id WHERE g.household_id=$1 ORDER BY g.id`, [user.household_id]) };
  }
  return { items: await q(`SELECT * FROM ${k} WHERE household_id=$1 ORDER BY ${order}`, [user.household_id]) };
});
export const POST = handle(async (req, { params }) => {
  const user = await requireUser();
  const k = kindOf(params);
  const b = await req.json();
  if (!b.name?.trim()) throw new HttpError(400, "Name is required");
  if (k === "goals" && b.category_id) b.link_from = new Date().toISOString().slice(0, 10);
  if (k === "debts" && b.start_balance == null) b.start_balance = b.balance;
  const cols = KINDS[k].filter((c) => b[c] !== undefined && b[c] !== "");
  const vals = cols.map((c) => b[c]);
  return one(`INSERT INTO ${k} (household_id, ${cols.join(",")}) VALUES ($1, ${cols.map((_, i) => "$" + (i + 2)).join(",")}) RETURNING *`,
    [user.household_id, ...vals]);
});
export const PATCH = handle(async (req, { params }) => {
  const user = await requireUser();
  const k = kindOf(params);
  const b = await req.json();
  if (k === "goals" && b.category_id !== undefined) b.link_from = b.category_id ? new Date().toISOString().slice(0, 10) : "";
  const cols = KINDS[k].filter((c) => b[c] !== undefined);
  if (!cols.length) return { ok: true };
  await q(`UPDATE ${k} SET ${cols.map((c, i) => `${c}=$${i + 3}`).join(",")} WHERE id=$1 AND household_id=$2`,
    [b.id, user.household_id, ...cols.map((c) => (b[c] === "" ? null : b[c]))]);
  return { ok: true };
});
export const DELETE = handle(async (req, { params }) => {
  const user = await requireUser();
  const k = kindOf(params);
  const id = Number(new URL(req.url).searchParams.get("id"));
  await q(`DELETE FROM ${k} WHERE id=$1 AND household_id=$2`, [id, user.household_id]);
  return { ok: true };
});
