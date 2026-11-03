---
version: 1
slug: 'apps-web-src-app-trade-page-tsx'
primary_target: 'apps/web/src/app/trade/page.tsx'
related_targets:
  [
    'apps/web/src/app/page.tsx',
    'apps/web/src/app/orders/page.tsx',
    'apps/web/src/app/markets/page.tsx',
    'apps/web/src/app/help/page.tsx',
    'apps/web/src/app/assets/page.tsx',
  ]
---

## Direction contract

THESIS: Make the Sui spot workflow feel as immediate and information-dense as a modern exchange terminal, with WhaleDEX's Vietnamese clarity and Testnet honesty always visible.

OWN-WORLD: Use shared slate surfaces and cyan actions across WhaleDEX. Use green and red for order sides and amber for environment and stale data. Preserve the WhaleDEX mark and Vietnamese navigation.

STORY: A Vietnamese-first individual Sui Testnet trader scans the pair and order book, reviews a swap, then signs in their wallet. Success is a fast, familiar trading workflow with the live Testnet state separated from any design demo. Demo candles and trade tape must carry persistent DEMO labels; never present them as market or on-chain records. Keep transaction and quote behavior owned by current Linear assignees.

FIRST VIEWPORT: Spot opens on SUI/DBUSDC with a Testnet marker, account controls, a real order book and depth chart, and the Spot order ticket. Mobile users can expand the book without losing the order form.

FORM: Spot uses BalanceManager for Market and Limit/Post-only. Swap is a separate wallet-funded route. Demo is opt-in and renders local fixtures for chart, market tape and form review. Testnet history shows its availability separately.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
