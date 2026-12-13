import { requireUser, handle } from "@/lib/auth";
import { monthView, currentYm } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => {
  const user = await requireUser();
  const ym = new URL(req.url).searchParams.get("ym") || currentYm();
  return monthView(user.household_id, ym);
});
