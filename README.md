# Penny Pinchers

A simple monthly budgeting app (Next.js + Postgres). Households sign up, start and close each month, link banks (Plaid) or scan statements, and chat to make changes.

## Environment variables
- `DATABASE_URL` – Postgres connection string (Neon)
- `SESSION_SECRET` – long random string
- `PLAID_CLIENT_ID`, `PLAID_SECRET` – Plaid keys (bank linking)
- `PLAID_ENV` – `production` (default) or `sandbox`
- `PLAID_REDIRECT_URI` – optional, e.g. https://penny-and-plan.vercel.app/plaid-oauth (must also be added in the Plaid dashboard)

## Category guessing
Every new transaction gets a guessed category first (`lib/guess-core.js`): what the household picked by hand last time for that merchant, then a vote across their past entries (closer wording, more recent, same direction and similar amount count more), then common keywords. Any category picked or corrected by hand is saved in `category_rules` and used from then on.
