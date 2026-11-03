import { parseSpotCandles, parseSpotTrades, spotIntervals } from '../../../lib/spot-market-data';

const indexer = 'https://deepbook-indexer.testnet.mystenlabs.com';
const pool = 'SUI_DBUSDC';

async function indexerData(path: string): Promise<unknown> {
  const response = await fetch(`${indexer}${path}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error('DeepBook Testnet indexer unavailable');
  return response.json();
}

export async function GET(request: Request) {
  const interval = new URL(request.url).searchParams.get('interval');
  if (!spotIntervals.some((supported) => supported === interval)) {
    return Response.json({ error: 'Unsupported candle interval' }, { status: 400 });
  }

  // Without a start time the indexer looks back only a few days.
  const start = Math.floor(Date.now() / 300_000) * 300 - 365 * 86_400;
  const [candles, trades] = await Promise.allSettled([
    indexerData(`/ohclv/${pool}?interval=${interval}&start_time=${start}&limit=120`).then(
      parseSpotCandles,
    ),
    indexerData(`/trades/${pool}?start_time=${start}&limit=15`).then(parseSpotTrades),
  ]);
  return Response.json({
    candles: candles.status === 'fulfilled' ? candles.value : null,
    trades: trades.status === 'fulfilled' ? trades.value : null,
  });
}
