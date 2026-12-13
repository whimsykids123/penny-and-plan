import { requireUser, handle } from "@/lib/auth";
import { closeMonth } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { ym } = await req.json();
  return closeMonth(user.household_id, ym);
});
