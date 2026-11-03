# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Individual spot traders using Sui Testnet who want to inspect a market, understand a trade before signing, and follow their assets and on-chain activity.

## Product Purpose

WhaleDEX provides a non-custodial spot trading experience on Sui with DeepBookV3. Users connect their own Sui wallet, review and sign transactions themselves, and use WhaleDEX to understand markets, trading-account balances, orders, and activity. Success means users can complete these tasks with clear transaction state and without confusing Testnet assets for real funds.

## Positioning

WhaleDEX pairs DeepBookV3's on-chain order book and settlement with a Vietnamese-first interface that explains the trade before the user's wallet signs it.

## Operating Context

The MVP runs on Sui Testnet. Users connect a Sui wallet and may use a separate on-chain DeepBook trading account (BalanceManager) for orders. They need to distinguish wallet balances from available, locked, and settled trading-account balances.

## Capabilities and Constraints

- Spot trading uses DeepBookV3 on Sui Testnet; the wallet holder signs every asset-affecting transaction.
- Sui and DeepBook are authoritative for balances, orders, fills, and settlement. Any server-side history is a derived read model.
- Mainnet trading, EVM, bridges, margin, perpetuals, and yield farming are outside the MVP.
- The interface is Vietnamese-first and must identify Testnet and experimental tokens clearly.
- Never present unverified balances, liquidity, prices, volume, or transaction success as facts.

## Brand Commitments

The product is named WhaleDEX. The user requested a distinct whale/ocean identity for the redesign.

## Evidence on Hand

The repository contains the approved MVP scope in `docs/prd-whaledex.md`, current implementation in `apps/web` and `apps/api`, and Testnet verification notes in `docs/testnet-verification.md`. No customer research, testimonials, or production market metrics are established; do not invent them.

## Product Principles

- The user retains custody and control of transaction signing.
- Show the intent and material trade details before wallet approval.
- Distinguish wallet funds, trading-account funds, and transaction states.
- Make Testnet status and data freshness explicit.
- Keep the read model subordinate to Sui and DeepBook.
