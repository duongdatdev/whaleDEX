# WhaleDEX

[![CI](https://github.com/duongdatdev/whaleDEX/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/duongdatdev/whaleDEX/actions/workflows/ci.yml)
[![PostgreSQL integration](https://github.com/duongdatdev/whaleDEX/actions/workflows/postgres-integration.yml/badge.svg?branch=main)](https://github.com/duongdatdev/whaleDEX/actions/workflows/postgres-integration.yml)
[![Web E2E](https://github.com/duongdatdev/whaleDEX/actions/workflows/web-e2e.yml/badge.svg?branch=main)](https://github.com/duongdatdev/whaleDEX/actions/workflows/web-e2e.yml)

**WhaleDEX is a non-custodial spot exchange on Sui Testnet.** Explore DeepBookV3 order books, swap tokens from a Sui wallet, or place and manage orders through a trading account. You review and sign each transaction in your wallet.

[Quick start](#quick-start) · [Trading guide](#trading-guide) · [Architecture](#architecture) · [Testing](#testing) · [Roadmap](docs/product/roadmap.md) · [All docs](docs/README.md)

![WhaleDEX in Brave with Slush connected, showing the SUI/DBUSDC chart, asks and limit order form](docs/images/whaledex-trade.png)

> [!IMPORTANT]
> **Testnet only.** Use test tokens. Keep SUI in your wallet for gas and verify the network and full coin type before signing. Two tokens can share the same symbol.

## Quick start

Install **Node.js 24** and **pnpm 11.19.0** as pinned in [package.json](package.json). You need network access to install dependencies and read Sui Testnet. You can explore markets without a wallet or a local database.

```sh
git clone https://github.com/duongdatdev/whaleDEX.git
cd whaleDEX
pnpm install --frozen-lockfile
pnpm --filter @whaledex/shared build
pnpm dev
```

Open the [trading terminal](http://localhost:3000/trade). Select a pair to inspect its price history, order book and recent fills. The interface and most [project documentation](docs/README.md) are in Vietnamese.

| Local service                                     | Expected result                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| [Web app](http://localhost:3000)                  | WhaleDEX opens with a Sui Testnet banner                                         |
| [API health](http://127.0.0.1:3001/health)        | `ok` confirms that Fastify is responding                                         |
| [Storage status](http://127.0.0.1:3001/v1/status) | `storage.status` is `ready` once PostgreSQL is connected and migrations have run |

<details>
<summary>Enable PostgreSQL for sessions, saved history and price alerts</summary>

1. Create a dedicated development database. The CI suite uses PostgreSQL 18.
2. If you do not already have local configuration, copy the [API template](apps/api/.env.example) to `apps/api/.env` and the [web template](apps/web/.env.example) to `apps/web/.env.local`.
3. Set `DATABASE_URL` in the API environment only. Keep database credentials out of browser code and version control.
4. Stop the development server, run `pnpm --filter @whaledex/api db:migrate`, then restart `pnpm dev`. Check the storage endpoint above.

If storage goes offline, features that depend on it may pause. Independent wallet and trading flows can continue while the wallet and network are available. See [local configuration](docs/operations/local-development.md) and [troubleshooting](docs/operations/troubleshooting.md).

</details>

## Trading guide

Choose **Kết nối ví** (Connect wallet) and select a [compatible Sui wallet](docs/features/wallet.md) on Testnet. The screenshots below were captured in Brave with Slush connected. Wallet addresses and transaction identifiers are redacted.

| [Swap from your wallet](docs/features/swap.md)                                                                              | [Track your assets](docs/features/portfolio.md)                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![Swap amount, slippage setting and connected Slush wallet](docs/images/whaledex-swap.png)](docs/images/whaledex-swap.png) | [![Connected portfolio showing token balances and a missing valuation notice](docs/images/whaledex-assets.png)](docs/images/whaledex-assets.png)                                       |
| Select the pair and direction, enter an amount and check the minimum output, fees and gas before signing.                   | **Tài sản** shows wallet balances separately from your trading account. When prices are missing, the total covers priced assets only. If none can be priced, the value is unavailable. |

### Place a spot order

1. Open [Assets](http://localhost:3000/assets) and choose **Nạp / Rút** (Deposit / Withdraw). Select or create a [DeepBook trading account](docs/engineering/balance-manager.md) and deposit test tokens. Swap draws directly from the wallet, while spot orders use the account's available balance.
2. In [Trade](docs/features/trading.md), check the pair, side, quantity, order book and data freshness. Choose an order type based on how you want the order to execute.
3. Review the transaction in your wallet. After signing, check the execution result, fills and remaining balance. A confirmed transaction can still leave an order open.

| Order type | Execution                                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| Market     | Takes available liquidity within a protective price limit and cancels any unfilled remainder.                              |
| Limit      | Can fill at the specified price or better. The remaining quantity can rest on the book until filled, cancelled or expired. |
| Post-only  | Adds liquidity to the book. An order that would immediately take liquidity cannot execute as a taker.                      |

The [market registry](apps/web/src/lib/deepbook.ts) lists seven Testnet pairs. Availability of a pair does not guarantee a current quote or liquidity on both sides.

| Quote token | Base tokens                  |
| ----------- | ---------------------------- |
| DBUSDC      | SUI, DEEP, DBUSDT, WAL, DBTC |
| SUI         | DEEP, WAL                    |

**Unknown transaction outcome?** Look up the [transaction digest](docs/features/transactions.md) in Sui Explorer before retrying. If you continue after the duplicate submission warning, the original entry stays in your history. An RPC timeout alone cannot tell you whether the transaction succeeded.

## Architecture

The browser builds transaction requests and passes them to the connected wallet for signing. Sui and DeepBook supply the authoritative order, settlement and balance data. PostgreSQL stores application state such as sessions and alerts.

| Workspace                           | Responsibility                                                              | Reference                                              |
| ----------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------ |
| [apps/web](apps/web/)               | Next.js App Router, market views, wallet integration and transaction review | [Frontend](docs/engineering/frontend.md)               |
| [apps/api](apps/api/)               | Fastify routes, market reads, sessions and background services              | [API reference](docs/engineering/api.md)               |
| [packages/shared](packages/shared/) | Zod schemas, network definitions and TypeScript contracts                   | [Data flow](docs/architecture/data-flow.md)            |
| [packages/config](packages/config/) | Shared TypeScript, ESLint and Prettier configuration                        | [Architecture overview](docs/architecture/overview.md) |

See [Sui and DeepBookV3](docs/engineering/blockchain.md) for token precision and price protection, and [PostgreSQL](docs/engineering/database.md) for migrations and recovery.

## Testing

Run the standard checks from the repository root.

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

| Additional check         | Command                                      | Prerequisites                                                                                               |
| ------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| PostgreSQL integration   | `pnpm --filter @whaledex/api test:postgres`  | Set `TEST_DATABASE_URL` to a dedicated test database. Without it the suite is skipped.                      |
| Desktop and mobile E2E   | `pnpm --filter @whaledex/web test:e2e`       | Install Chromium with `pnpm --filter @whaledex/web exec playwright install chromium`. Leave port 3173 free. |
| Read-only Testnet checks | `pnpm --filter @whaledex/web verify:testnet` | Run the API and allow network access to Testnet. This check does not sign a transaction.                    |

The [testing guide](docs/testing/strategy.md) describes each suite. The [traceability matrix](docs/testing/traceability.md) maps product requirements to implementation, tests and outstanding verification.

## Release status

The [MVP](docs/product/mvp-scope.md) focuses on the DEX. A trading flow is complete only after implementation, passing tests and verification on Sui Testnet. **Signed wallet swap verification is still pending** under [WHA-10](docs/testing/testnet-verification.md). The screenshots illustrate the interface and do not establish release readiness.

The [product vision](docs/product/vision.md) extends to a broader Web3 finance platform for beginners and experienced traders. [Predictions](docs/features/predictions.md), [Earn](docs/features/earn.md) and [Staking](docs/features/staking.md) include Testnet integrations and demo functionality. The [roadmap](docs/product/roadmap.md) covers their post-MVP release criteria.

## Contributing

Create a branch from `main` and keep each independent change in a separate Conventional Commit. Include relevant tests and open a pull request against `main` with the checks you ran. Review the [repository guidelines](AGENTS.md), [design guide](DESIGN.md) and [product requirements](docs/product/prd.md) before contributing.
