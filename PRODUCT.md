# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Web3 users from beginners to experienced traders. Beginners need understandable trade reviews and clear network/token context; experienced users need market depth, order controls, and precise transaction state. The MVP serves spot traders on Sui Testnet. These are product hypotheses, not validated research findings.

## Product Purpose

WhaleDEX is a Web3 financial platform with a decentralized exchange (DEX) at its core. Its first release provides non-custodial spot trading on Sui with DeepBookV3. The post-MVP product direction includes Predict, Earn, Staking, Referrals, and Leaderboard, each gated on its own evidence and release review. Existing routes, components, and demos do not imply launch readiness. Users connect their own Sui wallet, review and sign transactions themselves, and understand markets, trading-account balances, orders, and activity. The broader platform vision is documented separately from the Testnet MVP; success requires clear transaction state and no confusion between Testnet assets and real funds.

## Positioning

WhaleDEX pairs DeepBookV3's on-chain order book and settlement with a Vietnamese-first interface that explains the trade before the user's wallet signs it.

## Operating Context

The MVP runs on Sui Testnet. Users connect a Sui wallet and may use a separate on-chain DeepBook trading account (BalanceManager) for orders. They need to distinguish wallet balances from available, locked, and settled trading-account balances.

## Capabilities and Constraints

- Spot trading uses DeepBookV3 on Sui Testnet; the wallet holder signs every asset-affecting transaction.
- Sui and DeepBook are authoritative for balances, orders, fills, and settlement. Any server-side history is a derived read model.
- Predict, Earn, Staking, Referrals, and Leaderboard are post-MVP product tracks; see `docs/product/roadmap.md` for current code evidence and release gaps.
- Mainnet trading, EVM, bridges, perpetuals, and new financial products beyond the current Earn integration are unapproved and outside the MVP.
- The interface is Vietnamese-first and must identify Testnet and experimental tokens clearly.
- Never present unverified balances, liquidity, prices, volume, or transaction success as facts.

## Brand Commitments

The product is named WhaleDEX. The user requested a distinct whale/ocean identity for the redesign.

## Evidence on Hand

The canonical requirements are in `docs/product/prd.md`; vision, MVP scope, and roadmap are in `docs/product/`. Current implementation is in `apps/web` and `apps/api`; Testnet evidence and gaps are in `docs/testing/testnet-verification.md`. No customer research, testimonials, or production market metrics are established; do not invent them.

## Product Principles

- The user retains custody and control of transaction signing.
- Show the intent and material trade details before wallet approval.
- Distinguish wallet funds, trading-account funds, and transaction states.
- Make Testnet status and data freshness explicit.
- Keep the read model subordinate to Sui and DeepBook.
