import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { getMarket, type MarketId } from './deepbook';
import type { SpotTrade } from './spot-market-data';

type TransactionStream = ReturnType<SuiGrpcClient['subscriptionService']['subscribeTransactions']>;
type Frame = TransactionStream['responses'] extends AsyncIterable<infer T> ? T : never;
// Move event types retain the defining package ID across upgrades.
const orderFilled =
  '0xfb28c4cbc6865bd1c897d26aecbe1f8792d1509a20ffec692c800660cbec6982::order_info::OrderFilled';

export function readSpotFills(
  transaction: Pick<NonNullable<Frame['transaction']>, 'digest' | 'timestamp' | 'events'>,
  marketId: MarketId = 'SUI_DBUSDC',
): SpotTrade[] {
  const market = getMarket(marketId);
  if (!transaction.digest || !transaction.timestamp) return [];
  const time =
    Number(transaction.timestamp.seconds) * 1000 + Math.floor(transaction.timestamp.nanos / 1e6);
  if (!Number.isSafeInteger(time) || time <= 0 || time > 8_640_000_000_000_000) return [];
  return (transaction.events?.events ?? []).flatMap((event, index) => {
    if (event.eventType !== orderFilled || event.json?.kind.oneofKind !== 'structValue') return [];
    const fields = event.json.kind.structValue.fields;
    const field = (name: string) => {
      const value = fields[name]?.kind;
      return value?.oneofKind === 'stringValue' ? value.stringValue : '';
    };
    if (field('pool_id') !== market.pool) return [];
    const direction = fields.taker_is_bid?.kind;
    // DeepBook uses a 1e9 price scale adjusted for the two coin precisions.
    const price = Number(field('price')) / 10 ** (9 + market.quote.decimals - market.base.decimals);
    const size = Number(field('base_quantity')) / 10 ** market.base.decimals;
    if (
      direction?.oneofKind !== 'boolValue' ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isFinite(size) ||
      size <= 0
    )
      return [];
    return [
      {
        id: `${transaction.digest}${index}`,
        time,
        price,
        size,
        side: direction.boolValue ? 'buy' : 'sell',
      },
    ];
  });
}

export async function subscribeSpot(
  client: SuiGrpcClient,
  signal: AbortSignal,
  onReady: () => void,
  onTransaction: (fills: SpotTrade[]) => void,
  marketId: MarketId = 'SUI_DBUSDC',
) {
  const market = getMarket(marketId);
  if (client.network !== 'testnet') throw new Error('Expected Sui Testnet');
  const call = client.subscriptionService.subscribeTransactions(
    {
      filter: {
        terms: [
          {
            literals: [
              {
                negated: false,
                predicate: {
                  oneofKind: 'affectedObject',
                  affectedObject: { objectId: market.pool },
                },
              },
            ],
          },
        ],
      },
      readMask: {
        paths: ['digest', 'timestamp', 'events.events.event_type', 'events.events.json'],
      },
    },
    { abort: signal, timeout: 120_000 },
  );
  void call.status.catch(() => {});
  void call.trailers.catch(() => {});
  const headers = await call.headers;
  if (headers['x-sui-chain'] !== 'testnet') throw new Error('Expected Sui Testnet stream');
  let ready = false;
  for await (const frame of call.responses) {
    if (signal.aborted) return;
    if (!ready) {
      ready = true;
      onReady();
    }
    if (frame.transaction) onTransaction(readSpotFills(frame.transaction, marketId));
  }
}
