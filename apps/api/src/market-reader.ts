import { deepbook, testnetCoins, testnetPools } from '@mysten/deepbook-v3';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { resolveSuiConnection } from '@whaledex/shared';

export const testnetMarket = {
  id: 'SUI_DBUSDC' as const,
  network: 'testnet' as const,
  pool: testnetPools.SUI_DBUSDC!.address,
  base: { symbol: 'SUI', type: testnetCoins.SUI!.type, decimals: 9 },
  quote: { symbol: 'DBUSDC', type: testnetCoins.DBUSDC!.type, decimals: 6 },
};

export function createMarketReader(input: { grpcUrl?: string; timeoutMs?: number } = {}) {
  const config = resolveSuiConnection({ network: 'testnet', ...input });
  const client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: config.grpcUrl,
    timeout: Math.min(config.timeoutMs, 4000),
  });
  const db = client.$extend(deepbook({ address: '0x1' })).deepbook;
  async function verify() {
    const [{ response }, pool] = await Promise.all([
      client.ledgerService.getServiceInfo({}),
      db.getPoolIdByAssets(testnetMarket.base.type, testnetMarket.quote.type),
    ]);
    if (
      response.chain !== 'testnet' ||
      normalizeSuiAddress(pool) !== normalizeSuiAddress(testnetMarket.pool)
    )
      throw new Error('MARKET_MISMATCH');
    return response;
  }
  return {
    catalog: async () => {
      await verify();
      const params = await db.poolBookParams(testnetMarket.id);
      return {
        ...testnetMarket,
        tickSize: params.tickSize.toString(),
        lotSize: params.lotSize.toString(),
        minSize: params.minSize.toString(),
      };
    },
    book: async () => {
      const info = await verify();
      const book = await db.getLevel2TicksFromMid(testnetMarket.id, 8);
      const sourceUpdatedAt = info.timestamp
        ? Number(info.timestamp.seconds) * 1000 + Math.floor(info.timestamp.nanos / 1e6)
        : null;
      return { book, checkpoint: info.checkpointHeight?.toString() ?? null, sourceUpdatedAt };
    },
  };
}
export type MarketReader = ReturnType<typeof createMarketReader>;
