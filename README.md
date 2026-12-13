# Penny & Plan

A simple monthly budgeting app (Next.js + Postgres). Households sign up, start and close each month, link banks (Teller) or scan statements, and chat to make changes.

## Environment variables
- `DATABASE_URL` – Postgres connection string (Neon)
- `SESSION_SECRET` – long random string
- `TELLER_APP_ID` – Teller application id (bank linking)
- `TELLER_ENV` – `sandbox` | `development` | `production`
- `TELLER_CERT`, `TELLER_KEY` – Teller client certificate + private key (PEM; required outside sandbox)
