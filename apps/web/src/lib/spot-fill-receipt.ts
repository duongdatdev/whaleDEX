import { bcs } from '@mysten/sui/bcs';
import type { SuiClientTypes } from '@mysten/sui/client';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { formatUnits } from './amounts';
import { MARKET, getMarket, type MarketId } from './deepbook';

export type SpotReceiptKey = {
  manager: string;
  clientOrderId: string;
  market?: MarketId;
};

const orderFilled = bcs.struct('OrderFilled', {
  pool: bcs.Address,
  makerOrder: bcs.u128(),
  takerOrder: bcs.u128(),
  makerClient: bcs.u64(),
  takerClient: bcs.u64(),
  price: bcs.u64(),
  takerBid: bcs.bool(),
  takerFee: bcs.u64(),
  takerFeeInDeep: bcs.bool(),
  makerFee: bcs.u64(),
  makerFeeInDeep: bcs.bool(),
  base: bcs.u64(),
  quote: bcs.u64(),
  makerManager: bcs.Address,
  takerManager: bcs.Address,
  timestamp: bcs.u64(),
});

// Move event types retain their original package address across upgrades.
const eventType =
  '0xfb28c4cbc6865bd1c897d26aecbe1f8792d1509a20ffec692c800660cbec6982::order_info::OrderFilled';

export function readSpotFillReceipt(events: SuiClientTypes.Event[], order: SpotReceiptKey) {
  const manager = normalizeSuiAddress(order.manager);
  const market = getMarket(order.market ?? MARKET.key);
  let base = 0n;
  let quote = 0n;
  let deepFees = 0n;
  let allFeesInDeep = true;
  let fillCount = 0;
  for (const event of events) {
    if (event.eventType !== eventType) continue;
    const fill = orderFilled.parse(event.bcs);
    if (
      fill.pool !== normalizeSuiAddress(market.pool) ||
      fill.takerManager !== manager ||
      fill.takerClient !== order.clientOrderId
    )
      continue;
    base += BigInt(fill.base);
    quote += BigInt(fill.quote);
    if (fill.takerFeeInDeep) deepFees += BigInt(fill.takerFee);
    else allFeesInDeep = false;
    fillCount++;
  }
  if (!base) return undefined;
  return {
    base: formatUnits(base, market.base.decimals),
    quote: formatUnits(quote, market.quote.decimals),
    average: formatUnits(
      (quote * 10n ** BigInt(market.base.decimals)) / base,
      market.quote.decimals,
    ),
    fee: allFeesInDeep ? formatUnits(deepFees, market.fee.decimals) : undefined,
    fillCount,
  };
}
