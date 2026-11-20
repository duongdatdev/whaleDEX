import { deepbook, testnetCoins, testnetPools } from '@mysten/deepbook-v3';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { marketIdSchema, resolveSuiConnection } from '@whaledex/shared';
import type { z } from 'zod';

export type MarketId = z.infer<typeof marketIdSchema>;

const suiDbusdc = {
  id: 'SUI_DBUSDC' as const,
  network: 'testnet' as const,
  pool: testnetPools.SUI_DBUSDC!.address,
  base: { symbol: 'SUI', type: testnetCoins.SUI!.type, decimals: 9 },
  quote: { symbol: 'DBUSDC', type: testnetCoins.DBUSDC!.type, decimals: 6 },
};
const deepSui = {
  id: 'DEEP_SUI' as const,
  network: 'testnet' as const,
  pool: testnetPools.DEEP_SUI!.address,
  base: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  quote: { symbol: 'SUI', type: testnetCoins.SUI!.type, decimals: 9 },
};

export const testnetMarkets = { SUI_DBUSDC: suiDbusdc, DEEP_SUI: deepSui };

export function createMarketReader(input: { grpcUrl?: string; timeoutMs?: number } = {}) {
  const config = resolveSuiConnection({ network: 'testnet', ...input });
  const client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: config.grpcUrl,
    timeout: Math.min(config.timeoutMs, 4000),
  });
  const db = client.$extend(deepbook({ address: '0x1' })).deepbook;
  async function verify(marketId: MarketId) {
    const market = testnetMarkets[marketId];
    const [{ response }, pool] = await Promise.all([
      client.ledgerService.getServiceInfo({}),
      db.getPoolIdByAssets(market.base.type, market.quote.type),
    ]);
    if (
      response.chain !== 'testnet' ||
      normalizeSuiAddress(pool) !== normalizeSuiAddress(market.pool)
    )
      throw new Error('MARKET_MISMATCH');
    return response;
  }
  return {
    catalog: async (marketId: MarketId = 'SUI_DBUSDC') => {
      const market = testnetMarkets[marketId];
      await verify(marketId);
      const params = await db.poolBookParams(marketId);
      return {
        ...market,
        tickSize: params.tickSize.toString(),
        lotSize: params.lotSize.toString(),
        minSize: params.minSize.toString(),
      };
    },
    book: async (marketId: MarketId = 'SUI_DBUSDC') => {
      const info = await verify(marketId);
      const book = await db.getLevel2TicksFromMid(marketId, 8);
      const sourceUpdatedAt = info.timestamp
        ? Number(info.timestamp.seconds) * 1000 + Math.floor(info.timestamp.nanos / 1e6)
        : null;
      return { book, checkpoint: info.checkpointHeight?.toString() ?? null, sourceUpdatedAt };
    },
  };
}
export type MarketReader = ReturnType<typeof createMarketReader>;
