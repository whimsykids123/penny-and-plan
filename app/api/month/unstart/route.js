import { requireUser, handle } from "@/lib/auth";
import { unstartMonth } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { ym } = await req.json();
  return unstartMonth(user.household_id, ym);
});
