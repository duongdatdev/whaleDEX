import { deepbook, testnetCoins, testnetPools } from '@mysten/deepbook-v3';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { marketAssetSymbols, marketIdSchema, resolveSuiConnection } from '@whaledex/shared';
import type { z } from 'zod';

export type MarketId = z.infer<typeof marketIdSchema>;

export const testnetMarkets = Object.fromEntries(
  Object.entries(marketAssetSymbols).map(([id, [baseSymbol, quoteSymbol]]) => {
    const baseCoin = testnetCoins[baseSymbol as keyof typeof testnetCoins]!;
    const quoteCoin = testnetCoins[quoteSymbol as keyof typeof testnetCoins]!;
    return [
      id,
      {
        id,
        network: 'testnet' as const,
        pool: testnetPools[id as keyof typeof testnetPools]!.address,
        base: { symbol: baseSymbol, type: baseCoin.type, decimals: Math.log10(baseCoin.scalar) },
        quote: {
          symbol: quoteSymbol,
          type: quoteCoin.type,
          decimals: Math.log10(quoteCoin.scalar),
        },
      },
    ];
  }),
) as Record<
  MarketId,
  {
    id: MarketId;
    network: 'testnet';
    pool: string;
    base: { symbol: string; type: string; decimals: number };
    quote: { symbol: string; type: string; decimals: number };
  }
>;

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
