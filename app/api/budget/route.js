import { requireUser, handle } from "@/lib/auth";
import { setPlanned } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { ym, category_id, planned, date } = await req.json();
  await setPlanned(user.household_id, ym, Number(category_id), planned, date);
  return { ok: true };
});
