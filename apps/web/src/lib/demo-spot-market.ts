import { applySpotFills, type SpotCandle, type SpotTrade } from './spot-market-data';

export const demoTickMs = 700;
const simulatedStepMs = 3_000;
const minuteMs = 60_000;

export type DemoSpotMarket = {
  candles: SpotCandle[];
  trades: SpotTrade[];
  time: number;
  tick: number;
};

export function startDemoMarket(): DemoSpotMarket {
  const time = Date.UTC(2026, 0, 1, 2);
  const candles = Array.from({ length: 68 }, (_, index) => {
    const open = historicalPrice(index);
    const close = historicalPrice(index + 1);
    return {
      time: time - (69 - index) * minuteMs,
      open,
      close,
      high: Math.max(open, close) + 0.001 + (index % 5) * 0.0004,
      low: Math.min(open, close) - 0.001 - (index % 4) * 0.0005,
      volume: 32 + ((index * 17) % 60),
    };
  });
  // Seed the tape and the last two candles from the same fills.
  return Array.from({ length: 12 }).reduce<DemoSpotMarket>(advanceDemoMarket, {
    candles,
    trades: [],
    time: time - 12 * simulatedStepMs,
    tick: 0,
  });
}

function historicalPrice(index: number) {
  return Number(
    (1.46 + index * 0.0012 + Math.sin(index / 3) * 0.012 + Math.sin(index / 8) * 0.025).toFixed(4),
  );
}

export function advanceDemoMarket(market: DemoSpotMarket): DemoSpotMarket {
  const tick = market.tick + 1;
  const time = market.time + simulatedStepMs;
  const previous = market.candles.at(-1)!.close;
  const pressure = Math.sin(tick * 0.67) * 0.62 + Math.sin(tick * 0.19) * 0.38;
  const move = Math.max(1, Math.round(Math.abs(pressure) * 19)) * (pressure >= 0 ? 1 : -1);
  const price = (Math.round(previous * 10_000) + move) / 10_000;
  const fill: SpotTrade = {
    id: `demo-${tick}`,
    time,
    price,
    size: (8 + ((tick * 71) % 91)) / 10,
    side: move > 0 ? 'buy' : 'sell',
  };
  return {
    time,
    tick,
    candles: applySpotFills(market.candles, [fill], '1m').slice(-70),
    trades: [fill, ...market.trades].slice(0, 15),
  };
}

export function demoBook(market: DemoSpotMarket, side: SpotTrade['side']) {
  const last = market.trades[0]!;
  const direction = side === 'buy' ? -1 : 1;
  const mid = Math.round(last.price * 10_000);
  const spread = 2 + (market.tick % 3);
  return Array.from({ length: 10 }, (_, index) => ({
    price: (mid + direction * (spread + index * 3)) / 10_000,
    size: (20 + (((market.tick + 1) * (index + 17) * (side === 'buy' ? 11 : 13)) % 650)) / 10,
  }));
}
