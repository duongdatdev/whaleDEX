import { bcs } from '@mysten/sui/bcs';
import { describe, expect, it } from 'vitest';
import { MARKET, MARKETS } from './deepbook';
import { readSpotFillReceipt } from './spot-fill-receipt';

const trader = `0x${'11'.repeat(32)}`;
const maker = `0x${'22'.repeat(32)}`;
const packageId = '0xfb28c4cbc6865bd1c897d26aecbe1f8792d1509a20ffec692c800660cbec6982';

function event(pool: string, manager: string, clientId: number, quote: number, base = 2000000000) {
  const fields = [
    bcs.Address.serialize(pool),
    bcs.u128().serialize(1),
    bcs.u128().serialize(2),
    bcs.u64().serialize(44),
    bcs.u64().serialize(clientId),
    bcs.u64().serialize(quote),
    bcs.bool().serialize(true),
    bcs.u64().serialize(15000),
    bcs.bool().serialize(true),
    bcs.u64().serialize(0),
    bcs.bool().serialize(true),
    bcs.u64().serialize(base),
    bcs.u64().serialize(quote),
    bcs.Address.serialize(maker),
    bcs.Address.serialize(manager),
    bcs.u64().serialize(0),
  ];
  return {
    packageId,
    module: 'order_info',
    sender: trader,
    eventType: `${packageId}::order_info::OrderFilled`,
    bcs: Uint8Array.from(fields.flatMap((field) => [...field.toBytes()])),
    json: null,
  };
}

describe('Spot fill receipts by transaction', () => {
  it('aggregates only the matching taker fills with exact base, quote and fee units', () => {
    expect(
      readSpotFillReceipt(
        [
          event(MARKET.pool, trader, 7, 3080000),
          event(MARKET.pool, trader, 7, 3120000),
          event(MARKET.pool, trader, 8, 9990000),
          event(MARKET.pool, maker, 7, 9990000),
          event(maker, trader, 7, 9990000),
        ],
        { manager: trader, clientOrderId: '7' },
      ),
    ).toEqual({
      base: '4',
      quote: '6.2',
      average: '1.55',
      fee: '0.03',
      fillCount: 2,
    });
  });

  it('does not turn missing fill evidence into a zero-fill result', () => {
    expect(readSpotFillReceipt([], { manager: trader, clientOrderId: '7' })).toBeUndefined();
  });

  it('identifies DEEP/SUI fills using the selected pool and its two token decimals', () => {
    const matches = event(MARKETS.DEEP_SUI.pool, trader, 7, 525000000, 20000000);
    expect(readSpotFillReceipt([matches], { manager: trader, clientOrderId: '7' })).toBeUndefined();
    expect(
      readSpotFillReceipt([matches, event(MARKET.pool, trader, 7, 3080000)], {
        manager: trader,
        clientOrderId: '7',
        market: 'DEEP_SUI',
      }),
    ).toEqual({ base: '20', quote: '0.525', average: '0.02625', fee: '0.015', fillCount: 1 });
  });

  it('scales DBTC/DBUSDC receipts using the selected market precisions', () => {
    expect(
      readSpotFillReceipt([event(MARKETS.DBTC_DBUSDC.pool, trader, 9, 3100000, 200000000)], {
        manager: trader,
        clientOrderId: '9',
        market: 'DBTC_DBUSDC',
      }),
    ).toEqual({ base: '2', quote: '3.1', average: '1.55', fee: '0.015', fillCount: 1 });
  });
});
