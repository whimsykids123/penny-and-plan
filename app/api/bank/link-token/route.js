import { requireUser, handle, HttpError } from "@/lib/auth";
import { plaid, plaidReady } from "@/lib/plaid";
export const dynamic = "force-dynamic";
export const POST = handle(async () => {
  const user = await requireUser();
  if (!plaidReady()) throw new HttpError(400, "Bank linking isn't turned on for this app yet.");
  const body = {
    client_name: "Penny Pinchers",
    language: "en",
    country_codes: ["US"],
    user: { client_user_id: `household-${user.household_id}` },
    products: ["transactions"],
    transactions: { days_requested: 90 },
  };
  if (process.env.PLAID_REDIRECT_URI) body.redirect_uri = process.env.PLAID_REDIRECT_URI;
  const t = await plaid("/link/token/create", body);
  return { link_token: t.link_token };
});
