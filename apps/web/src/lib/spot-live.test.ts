import { expect, it } from 'vitest';
import { MARKET, MARKETS } from './deepbook';
import { readSpotFills } from './spot-live';

it('matches the DeepBook indexer ID, timestamp and units for a confirmed Testnet fill', () => {
  const string = (value: string) => ({
    kind: { oneofKind: 'stringValue' as const, stringValue: value },
  });
  const filled = {
    eventType:
      '0xfb28c4cbc6865bd1c897d26aecbe1f8792d1509a20ffec692c800660cbec6982::order_info::OrderFilled',
    json: {
      kind: {
        oneofKind: 'structValue' as const,
        structValue: {
          fields: {
            pool_id: string(MARKET.pool),
            price: string('1767620'),
            base_quantity: string('400000000'),
            taker_is_bid: { kind: { oneofKind: 'boolValue' as const, boolValue: true } },
          },
        },
      },
    },
  };
  expect(
    readSpotFills({
      digest: 'DzK26m7HMqt3P2ZTFGqVz85YA5kc2eSDN7ADyaUU4tr5',
      timestamp: { seconds: 1796577413n, nanos: 45_000_000 },
      events: { events: [...Array.from({ length: 10 }, () => ({})), filled] },
    }),
  ).toEqual([
    {
      id: 'DzK26m7HMqt3P2ZTFGqVz85YA5kc2eSDN7ADyaUU4tr510',
      time: 1796577413045,
      price: 1.76762,
      size: 0.4,
      side: 'buy',
    },
  ]);
});

it('scales live DBTC/DBUSDC fills by the selected pool precision', () => {
  const string = (value: string) => ({
    kind: { oneofKind: 'stringValue' as const, stringValue: value },
  });
  const filled = {
    eventType:
      '0xfb28c4cbc6865bd1c897d26aecbe1f8792d1509a20ffec692c800660cbec6982::order_info::OrderFilled',
    json: {
      kind: {
        oneofKind: 'structValue' as const,
        structValue: {
          fields: {
            pool_id: string(MARKETS.DBTC_DBUSDC.pool),
            price: string('15500000'),
            base_quantity: string('200000000'),
            taker_is_bid: { kind: { oneofKind: 'boolValue' as const, boolValue: true } },
          },
        },
      },
    },
  };
  expect(
    readSpotFills(
      {
        digest: 'DzK26m7HMqt3P2ZTFGqVz85YA5kc2eSDN7ADyaUU4tr5',
        timestamp: { seconds: 1796577413n, nanos: 45_000_000 },
        events: { events: [filled] },
      },
      'DBTC_DBUSDC',
    ),
  ).toMatchObject([{ price: 1.55, size: 2, side: 'buy' }]);
});
