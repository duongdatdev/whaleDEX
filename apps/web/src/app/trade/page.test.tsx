import { expect, it } from 'vitest';
import TradePage from './page';
import { TradePageClient } from './trade-page-client';

it('keeps SUI/DBUSDC as the default pair', async () => {
  const page = await TradePage({ searchParams: Promise.resolve({}) });
  expect(page.type).toBe(TradePageClient);
  expect(page.props.initialMarketId).toBe('SUI_DBUSDC');
});

it('loads an allowlisted pair from the market query parameter', async () => {
  const page = await TradePage({ searchParams: Promise.resolve({ market: 'DBTC_DBUSDC' }) });
  expect(page.props.initialMarketId).toBe('DBTC_DBUSDC');
});

it('falls back to the default pair for an unknown market', async () => {
  const page = await TradePage({ searchParams: Promise.resolve({ market: 'UNKNOWN' }) });
  expect(page.props.initialMarketId).toBe('SUI_DBUSDC');
});
