'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  applySpotFills,
  mergeSpotTrades,
  spotIntervals,
  type SpotInterval,
  type SpotMarketData,
  type SpotTrade,
} from '../lib/spot-market-data';
import { SpotCandlestickChart, spotNumber } from './spot-candlestick-chart';
import type { MarketId } from '../lib/deepbook';

const refreshMs = 5_000;
const maxRetryAfterMs = 30 * 60_000;
function retryAfterDelay(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return undefined;
  const seconds = Number(value);
  const target = Number.isFinite(seconds) ? now + seconds * 1000 : Date.parse(value);
  if (!Number.isFinite(target)) return undefined;
  return Math.min(maxRetryAfterMs, Math.max(1000, target - now));
}
const tradeTime = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function SpotMarketPanels({
  depth,
  book,
  live = false,
  liveFills = [],
  liveVersion = 0,
  marketId = 'SUI_DBUSDC',
  baseSymbol = 'SUI',
  quoteSymbol = 'DBUSDC',
}: {
  depth: ReactNode;
  book?: ReactNode;
  live?: boolean;
  liveFills?: SpotTrade[];
  liveVersion?: number;
  marketId?: MarketId;
  baseSymbol?: string;
  quoteSymbol?: string;
}) {
  const [interval, setInterval] = useState<SpotInterval>('1d');
  const [showDepth, setShowDepth] = useState(false);
  const [tab, setTab] = useState<'book' | 'trades'>('book');
  const [snapshot, setSnapshot] = useState<
    SpotMarketData & { interval: SpotInterval; marketId: MarketId }
  >();
  const [status, setStatus] = useState<
    SpotMarketData & { interval: SpotInterval; marketId: MarketId }
  >();
  const [retryAfterMs, setRetryAfterMs] = useState<number>();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      let data: SpotMarketData = { candles: null, trades: null };
      let delay = live ? 30_000 : refreshMs;
      try {
        const response = await fetch(`/api/spot-market?market=${marketId}&interval=${interval}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.status === 429) {
          const retry = retryAfterDelay(response.headers.get('Retry-After'));
          if (retry !== undefined) {
            delay = retry;
            setRetryAfterMs(retry);
          } else {
            setRetryAfterMs(undefined);
          }
        } else {
          setRetryAfterMs(undefined);
        }
        if (response.ok) data = await response.json();
      } catch {
        // Preserve the previous series through transient fetch and indexer errors.
      }
      if (controller.signal.aborted) return;
      setStatus({ ...data, interval, marketId });
      setSnapshot((previous) => {
        const sameSource = previous?.interval === interval && previous.marketId === marketId;
        return {
          interval,
          marketId,
          freshness: data.freshness,
          candles: data.candles ?? (sameSource ? previous.candles : null),
          trades: data.trades ?? (sameSource ? previous.trades : null),
        };
      });
      timer = setTimeout(refresh, delay);
    }

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [interval, live, liveVersion, marketId]);

  const history =
    snapshot?.interval === interval && snapshot.marketId === marketId ? snapshot.candles : null;
  const indexedTrades =
    snapshot?.interval === interval && snapshot.marketId === marketId ? snapshot.trades : null;
  const indexedIds = new Set(indexedTrades?.map((trade) => trade.id));
  const indexedTime = indexedTrades?.[0]?.time ?? 0;
  const pendingFills = mergeSpotTrades([], liveFills).filter(
    (fill) => fill.time >= indexedTime && !indexedIds.has(fill.id),
  );
  // Only merge streamed fills when the matching trade IDs are available for deduplication.
  const candles =
    history && status?.trades && status.candles
      ? applySpotFills(history, pendingFills, interval)
      : history;
  const trades =
    indexedTrades || pendingFills.length
      ? mergeSpotTrades(indexedTrades ?? [], pendingFills, 15)
      : null;
  const candleStatus =
    status?.interval === interval && status.marketId === marketId ? status : undefined;

  return (
    <>
      <section
        id="depth"
        className="panel terminal-depth"
        aria-label="Biểu đồ thị trường"
        tabIndex={-1}
      >
        <div className="spot-chart-toolbar">
          <div className="spot-chart-controls" role="group" aria-label="Loại biểu đồ">
            <button type="button" aria-pressed={!showDepth} onClick={() => setShowDepth(false)}>
              Nến
            </button>
            <button type="button" aria-pressed={showDepth} onClick={() => setShowDepth(true)}>
              Độ sâu
            </button>
          </div>
          <h2>
            {baseSymbol} / {quoteSymbol} · DeepBook
          </h2>
          {!showDepth && (
            <div className="spot-chart-controls" role="group" aria-label="Khung thời gian">
              {spotIntervals.map((period) => (
                <button
                  key={period}
                  type="button"
                  aria-pressed={interval === period}
                  onClick={() => setInterval(period)}
                >
                  {period}
                </button>
              ))}
            </div>
          )}
        </div>
        {showDepth ? (
          depth
        ) : (
          <>
            {candles?.length ? (
              <SpotCandlestickChart
                candles={candles}
                lastTradeId={trades?.[0]?.id}
                baseSymbol={baseSymbol}
                quoteSymbol={quoteSymbol}
              />
            ) : (
              <div className="spot-chart-empty">
                {candleStatus && depth}
                <p>
                  {!candleStatus
                    ? 'Đang tải biểu đồ nến…'
                    : candleStatus.candles
                      ? 'Chưa có giao dịch trong khung dữ liệu này.'
                      : 'Chưa tải được biểu đồ nến.'}
                </p>
              </div>
            )}
            <p className="spot-feed-note" role="status">
              {retryAfterMs !== undefined
                ? `Giới hạn lượt đọc · Thử lại sau ${Math.ceil(retryAfterMs / 1000)} giây`
                : candleStatus?.freshness?.some(
                      (feed) => feed.status === 'stale' && feed.sourceUpdatedAt !== null,
                    )
                  ? 'Dữ liệu nguồn đã cũ · Đang làm mới'
                  : candleStatus && !candleStatus.candles
                    ? 'Mất kết nối nguồn nến · Đang thử lại'
                    : candleStatus && !candleStatus.trades
                      ? 'Chưa tải được lượt khớp · Đang thử lại'
                      : live
                        ? 'Đang nghe lượt khớp on-chain'
                        : 'Đang kết nối luồng · Làm mới dự phòng mỗi 5 giây'}
              {Boolean(candles?.length) && ' · Chỉ hiện các kỳ có giao dịch · UTC+7'}
            </p>
          </>
        )}
      </section>
      <section
        id="markets"
        className="panel terminal-book"
        aria-label="Sổ lệnh và khớp gần đây"
        tabIndex={-1}
      >
        <div className="book-switch" role="group" aria-label="Dữ liệu thị trường">
          <button type="button" aria-pressed={tab === 'book'} onClick={() => setTab('book')}>
            Sổ lệnh
          </button>
          <button type="button" aria-pressed={tab === 'trades'} onClick={() => setTab('trades')}>
            Khớp gần
          </button>
        </div>
        {tab === 'book' ? (
          <div className="terminal-book-body">{book}</div>
        ) : (
          <div className="terminal-book-body">
            {trades?.length ? (
              <table className="spot-trades">
                <thead>
                  <tr>
                    <th scope="col">Giá</th>
                    <th scope="col">SL ({baseSymbol})</th>
                    <th scope="col">Giờ</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.map((trade) => (
                    <tr
                      key={trade.id}
                      className={
                        pendingFills.some((fill) => fill.id === trade.id)
                          ? 'spot-new-fill'
                          : undefined
                      }
                    >
                      <td
                        className={trade.side === 'buy' ? 'spot-bid' : 'spot-ask'}
                        aria-label={`${trade.side === 'buy' ? 'Mua' : 'Bán'} ${spotNumber.format(trade.price)} ${quoteSymbol}`}
                      >
                        {spotNumber.format(trade.price)}
                      </td>
                      <td>{spotNumber.format(trade.size)}</td>
                      <td>
                        <time
                          dateTime={new Date(trade.time).toISOString()}
                          title={new Date(trade.time).toLocaleString('vi-VN', {
                            timeZone: 'Asia/Ho_Chi_Minh',
                          })}
                        >
                          {tradeTime.format(trade.time)}
                        </time>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="data-empty">
                {!candleStatus
                  ? 'Đang tải lượt khớp…'
                  : trades
                    ? 'Chưa có lượt khớp.'
                    : 'Chưa tải được lượt khớp.'}
              </p>
            )}
            {candleStatus && !candleStatus.trades && (
              <p className="spot-feed-note" role="status">
                Mất kết nối nguồn khớp · Đang thử lại
              </p>
            )}
          </div>
        )}
      </section>
    </>
  );
}
