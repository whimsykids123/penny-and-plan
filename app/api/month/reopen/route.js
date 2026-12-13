import { requireUser, handle } from "@/lib/auth";
import { reopenMonth } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { ym } = await req.json();
  return reopenMonth(user.household_id, ym);
});
