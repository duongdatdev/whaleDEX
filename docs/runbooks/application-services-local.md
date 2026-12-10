# Local application services

The API's private application services use PostgreSQL for durable state. Without `DATABASE_URL`, the API remains usable for public reads, while alerts, wallet sessions, Points, Referrals, Outcomes, and claims return unavailable responses.

## Start locally

1. Use Node.js 24 and install dependencies with `pnpm install --frozen-lockfile`.
2. Copy `apps/api/.env.example` to `apps/api/.env`. Set `DATABASE_URL` to a local PostgreSQL database and keep this real environment file out of Git.
3. Run `pnpm --filter @whaledex/api db:migrate` to create the document store tables.
4. Run `pnpm dev` from the repository root. The web app defaults to `http://localhost:3000` and its API proxy uses `http://127.0.0.1:3001`.

For a different web origin, set `APP_ORIGIN` to the browser's URL origin in both `apps/api/.env` and `apps/web/.env.local`. Set `API_ORIGIN` in `apps/web/.env.local` if the API runs at a different HTTP origin. Restart both services after changing origin settings.

## Check service behavior

- API tests use an in-memory store and do not need PostgreSQL or public Sui RPC access: `pnpm --filter @whaledex/api test`.
- `GET /v1/portfolio/history` requires the verified wallet session cookie for the same address in the query.
- Alert thresholds are evaluated against the configured trade provider. Sandbox Outcomes, Points, and Referrals use clearly labeled fixture data.
- Do not use fixture results as proof of Testnet balances, trade fills, or market activity.

## Admin

Set `ADMIN_WALLET_ADDRESSES` in `apps/api/.env` to the comma-separated, full public Sui addresses of the operators. Restart the API after adding or removing addresses. With an empty allowlist or no database connection, admin endpoints are disabled. Use HTTPS for public origins. Local loopback HTTP is supported for development.

Open `/admin` on the configured web origin, connect an allowed wallet, and sign the admin message. The admin session lasts 15 minutes and is separate from a normal wallet session. Operators can edit drafts, publish, archive, and restore announcements. Only published announcements appear at `/announcements`. The dashboard retains up to 100 announcements and the latest 200 audit entries.
