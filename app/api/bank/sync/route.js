import { requireUser, handle } from "@/lib/auth";
import { syncAll } from "./lib";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const POST = handle(async () => {
  const user = await requireUser();
  return syncAll(user.household_id);
});
