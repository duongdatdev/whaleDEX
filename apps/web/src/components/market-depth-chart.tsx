import type { MarketSnapshot } from '../lib/deepbook';

type Level = { price: number; quantity: number };
type DepthPaths = { line: string; area: string };

const DEPTH_RANGE = 0.02;

function depth(levels: Level[]): Level[] {
  return levels
    .filter(
      (level) =>
        Number.isFinite(level.price) &&
        Number.isFinite(level.quantity) &&
        level.price > 0 &&
        level.quantity > 0,
    )
    .sort((a, b) => a.price - b.price);
}

function pathsFor(
  levels: Level[],
  min: number,
  max: number,
  maxDepth: number,
  side: 'bid' | 'ask',
): DepthPaths | undefined {
  if (levels.length === 0) return undefined;
  const xFor = (price: number) => 16 + ((price - min) / (max - min)) * 368;
  const yFor = (quantity: number) => 122 - (quantity / maxDepth) * 98;

  if (side === 'bid') {
    let remaining = levels.reduce((total, level) => total + level.quantity, 0);
    const startY = yFor(remaining);
    let line = `M 16 ${startY}`;
    let area = `M 16 122 L 16 ${startY}`;
    for (const level of levels) {
      const x = xFor(level.price);
      const nextY = yFor(remaining - level.quantity);
      line += ` L ${x} ${yFor(remaining)} L ${x} ${nextY}`;
      area += ` L ${x} ${yFor(remaining)} L ${x} ${nextY}`;
      remaining -= level.quantity;
    }
    return { line: `${line} L 384 122`, area: `${area} L 384 122 Z` };
  }

  let accumulated = 0;
  let line = 'M 16 122';
  let area = 'M 16 122';
  for (const level of levels) {
    const x = xFor(level.price);
    const nextY = yFor(accumulated + level.quantity);
    line += ` L ${x} ${yFor(accumulated)} L ${x} ${nextY}`;
    area += ` L ${x} ${yFor(accumulated)} L ${x} ${nextY}`;
    accumulated += level.quantity;
  }
  const endY = yFor(accumulated);
  return { line: `${line} L 384 ${endY} L 384 122`, area: `${area} L 384 ${endY} L 384 122 Z` };
}

export function MarketDepthChart({ market }: { market: MarketSnapshot }) {
  const bids = depth(
    market.book.bid_prices.map((price, index) => ({
      price: Number(price),
      quantity: Number(market.book.bid_quantities[index]),
    })),
  );
  const asks = depth(
    market.book.ask_prices.map((price, index) => ({
      price: Number(price),
      quantity: Number(market.book.ask_quantities[index]),
    })),
  );
  const allLevels = [...bids, ...asks];
  if (allLevels.length === 0) return null;

  const bestBid = bids.at(-1)?.price;
  const bestAsk = asks[0]?.price;
  const center = bestBid && bestAsk ? (bestBid + bestAsk) / 2 : (bestBid ?? bestAsk)!;
  const radius =
    bestBid && bestAsk
      ? Math.max(center * DEPTH_RANGE, (bestAsk - bestBid) * 0.75)
      : center * DEPTH_RANGE;
  const minPrice = center - radius;
  const maxPrice = center + radius;
  const inRange = ({ price }: Level) => price >= minPrice && price <= maxPrice;
  const visibleBids = bids.filter(inRange);
  const visibleAsks = asks.filter(inRange);
  const clippedCount = allLevels.length - visibleBids.length - visibleAsks.length;
  const levels = [...visibleBids, ...visibleAsks];
  if (levels.length === 0) return null;

  const maxDepth = Math.max(
    visibleBids.reduce((total, level) => total + level.quantity, 0),
    visibleAsks.reduce((total, level) => total + level.quantity, 0),
  );
  const bidPaths = pathsFor(visibleBids, minPrice, maxPrice, maxDepth, 'bid');
  const askPaths = pathsFor(visibleAsks, minPrice, maxPrice, maxDepth, 'ask');

  return (
    <div className="depth-chart" role="group" aria-label="Độ sâu sổ lệnh">
      <div className="depth-chart-heading">
        <h3>Độ sâu sổ lệnh</h3>
        <span>Khối lượng tích lũy · {bestBid && bestAsk ? 'Hai phía' : 'Sổ lệnh một phía'}</span>
      </div>
      <svg
        viewBox="0 0 400 150"
        role="img"
        aria-label="Đồ thị độ sâu từ các mức giá trong sổ lệnh hiện tại"
      >
        {[24, 56, 89].map((y) => (
          <line key={y} className="depth-gridline" x1="16" x2="384" y1={y} y2={y} />
        ))}
        <path className="depth-axis" d="M 16 122 H 384" />
        {bidPaths && (
          <>
            <path className="depth-area depth-bids" d={bidPaths.area} />
            <path className="depth-line depth-bids" d={bidPaths.line} />
          </>
        )}
        {askPaths && (
          <>
            <path className="depth-area depth-asks" d={askPaths.area} />
            <path className="depth-line depth-asks" d={askPaths.line} />
          </>
        )}
        <text className="depth-label" x="16" y="143">
          {minPrice.toPrecision(5)}
        </text>
        <text className="depth-label" x="384" y="143" textAnchor="end">
          {maxPrice.toPrecision(5)}
        </text>
      </svg>
      <div className="depth-legend">
        <span className="depth-bid-key">Mua · {visibleBids.length} mức</span>
        <span className="depth-ask-key">Bán · {visibleAsks.length} mức</span>
      </div>
      {clippedCount > 0 && (
        <p className="depth-clipped">
          {clippedCount} mức giá ngoài phạm vi biểu đồ; xem đầy đủ trong sổ lệnh.
        </p>
      )}
    </div>
  );
}
