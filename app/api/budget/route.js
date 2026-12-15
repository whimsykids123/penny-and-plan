import { requireUser, handle } from "@/lib/auth";
import { setPlanned, setParts } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { ym, category_id, planned, date, parts } = await req.json();
  if (Array.isArray(parts)) return setParts(user.household_id, ym, Number(category_id), parts);
  await setPlanned(user.household_id, ym, Number(category_id), planned, date);
  return { ok: true };
});
