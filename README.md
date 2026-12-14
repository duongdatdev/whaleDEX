# WhaleDEX

WhaleDEX is a non-custodial spot exchange on **Sui Testnet**. It uses the DeepBookV3 order book and lets you review and sign transactions in your own Sui wallet. The interface is in Vietnamese.

[Quick start](#quick-start) · [Documentation](docs/README.md) · [Architecture](docs/architecture/overview.md) · [Roadmap](docs/product/roadmap.md)

![WhaleDEX spot terminal showing the SUI/DBUSDC candlestick chart, order book and limit order form](docs/images/whaledex-trade.png)

> **Testnet only.** Use test tokens and keep SUI in your wallet for gas. Check the network and full coin type before signing. Different tokens can share a symbol.

## Choose where to trade

|                | [Swap](docs/features/swap.md)                | [Spot trading](docs/features/trading.md)                                               |
| -------------- | -------------------------------------------- | -------------------------------------------------------------------------------------- |
| Funding source | Tokens in your Sui wallet                    | Tokens deposited into a DeepBook [BalanceManager](docs/engineering/balance-manager.md) |
| How it works   | Exchange one token for another using a quote | Place a market, limit or post-only order                                               |
| Before signing | Check the minimum output, slippage and fees  | Check the side, size, price protection and available balance                           |
| After signing  | Verify the amount received in your wallet    | Track fills, remaining orders and trading account balances                             |

<details>
<summary>View the Swap screen</summary>

![Swap screen showing the trading pair, input amount, slippage limit and wallet connection panel](docs/images/whaledex-swap.png)

</details>

<details>
<summary>View the Assets screen</summary>

![Assets screen before wallet connection, showing the supported tokens, trading account and order history tabs](docs/images/whaledex-assets.png)

</details>

The [Assets page](docs/features/portfolio.md) separates wallet balances from funds available for trading, locked in orders or awaiting settlement. If prices are missing, the portfolio shows a partial total or marks the value as unavailable.

If a transaction has an **unknown outcome**, check its [transaction digest](docs/features/transactions.md) in Sui Explorer before submitting again. You can continue after acknowledging the duplicate transaction warning. The original entry stays in your history.

## Quick start

Install **Node.js 24** and **pnpm 11.19.0** as specified in [package.json](package.json). From the repository root, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm --filter @whaledex/shared build
pnpm dev
```

Open [WhaleDEX](http://localhost:3000) or go straight to the [trading terminal](http://localhost:3000/trade). You can explore markets without a wallet. To trade, [connect a Sui wallet](docs/features/wallet.md) and switch to Testnet.

| Local endpoint                                    | What to check                                                                    |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| [Web app](http://localhost:3000/help)             | In-app guides and Testnet setup                                                  |
| [API health](http://127.0.0.1:3001/health)        | An `ok` response means the API is running                                        |
| [Storage status](http://127.0.0.1:3001/v1/status) | `storage.status` is `ready` when PostgreSQL is available and migrations have run |

Market data and independent wallet flows can work without PostgreSQL. Verified sessions, server-side history and price alerts require storage. See [local development](docs/operations/local-development.md) for database setup and [troubleshooting](docs/operations/troubleshooting.md) for connection or build issues.

## Release status

The [MVP](docs/product/mvp-scope.md) focuses on the DEX. Each trading flow needs working code, passing tests and a verified outcome on Sui Testnet. **Signed transaction verification is still pending**, including the wallet swap tracked as [WHA-10](docs/testing/testnet-verification.md).

The [long-term vision](docs/product/vision.md) covers a broader Web3 finance platform for beginners and experienced traders. Predictions, Earn and Staking include Testnet integrations and demo functionality. The [roadmap](docs/product/roadmap.md) lists the release criteria for each product.

## Development

| Workspace                           | Responsibility                                                 |
| ----------------------------------- | -------------------------------------------------------------- |
| [apps/web](apps/web/)               | Next.js App Router, wallet integration and transaction review  |
| [apps/api](apps/api/)               | Fastify routes, market data, sessions and application services |
| [packages/shared](packages/shared/) | Shared Zod schemas and TypeScript types                        |
| [packages/config](packages/config/) | TypeScript, ESLint and Prettier configuration                  |

Create a branch from `main`, use a separate Conventional Commit for each independent change and open a pull request against `main`. Review the [repository guidelines](AGENTS.md) and [design guide](DESIGN.md) before contributing.

Run the standard checks from the repository root.

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The [testing guide](docs/testing/strategy.md) covers PostgreSQL integration tests, Playwright and read-only Testnet checks. The [traceability matrix](docs/testing/traceability.md) maps requirements to code, tests and outstanding verification. Most linked project documentation is in Vietnamese.
