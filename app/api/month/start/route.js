import { requireUser, handle } from "@/lib/auth";
import { startMonth } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { ym, amounts, parts, repeats } = await req.json();
  return startMonth(user.household_id, ym, amounts, parts, repeats);
});
