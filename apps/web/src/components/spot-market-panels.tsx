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

const refreshMs = 5_000;
const tradeTime = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function SpotMarketPanels({
  depth,
  market,
  live = false,
  liveFills = [],
  liveVersion = 0,
}: {
  depth: ReactNode;
  market: ReactNode;
  live?: boolean;
  liveFills?: SpotTrade[];
  liveVersion?: number;
}) {
  const [interval, setInterval] = useState<SpotInterval>('1d');
  const [showDepth, setShowDepth] = useState(false);
  const [snapshot, setSnapshot] = useState<SpotMarketData & { interval: SpotInterval }>();
  const [status, setStatus] = useState<SpotMarketData & { interval: SpotInterval }>();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      let data: SpotMarketData = { candles: null, trades: null };
      try {
        const response = await fetch(`/api/spot-market?interval=${interval}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.ok) data = await response.json();
      } catch {
        // Preserve the previous series through transient fetch and indexer errors.
      }
      if (controller.signal.aborted) return;
      setStatus({ ...data, interval });
      setSnapshot((previous) => ({
        interval,
        freshness: data.freshness,
        candles:
          data.candles && data.trades
            ? data.candles
            : previous?.interval === interval
              ? previous.candles
              : null,
        trades: data.candles && data.trades ? data.trades : (previous?.trades ?? null),
      }));
      timer = setTimeout(refresh, live ? 30_000 : refreshMs);
    }

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [interval, live, liveVersion]);

  const history = snapshot?.interval === interval ? snapshot.candles : null;
  const indexedTrades = snapshot?.trades;
  const indexedIds = new Set(indexedTrades?.map((trade) => trade.id));
  const indexedTime = indexedTrades?.[0]?.time ?? 0;
  const pendingFills = mergeSpotTrades([], liveFills).filter(
    (fill) => fill.time >= indexedTime && !indexedIds.has(fill.id),
  );
  const candles = history && applySpotFills(history, pendingFills, interval);
  const trades =
    indexedTrades || pendingFills.length
      ? mergeSpotTrades(indexedTrades ?? [], pendingFills, 15)
      : null;
  const candleStatus = status?.interval === interval ? status : undefined;

  return (
    <>
      <section id="depth" className="panel terminal-depth" aria-label="Biểu đồ thị trường">
        <div className="spot-panel-header">
          <h2>Biểu đồ SUI / DBUSDC</h2>
          <span className={live ? 'spot-bid' : undefined}>
            {live ? 'Live · DeepBook Testnet' : 'DeepBook Testnet'}
          </span>
        </div>
        <div className="spot-chart-toolbar">
          <div className="spot-chart-controls" role="group" aria-label="Loại biểu đồ">
            <button type="button" aria-pressed={!showDepth} onClick={() => setShowDepth(false)}>
              Nến
            </button>
            <button type="button" aria-pressed={showDepth} onClick={() => setShowDepth(true)}>
              Độ sâu
            </button>
          </div>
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
              <SpotCandlestickChart candles={candles} lastTradeId={trades?.[0]?.id} />
            ) : (
              <p className="spot-chart-empty">
                {!candleStatus
                  ? 'Đang tải biểu đồ nến…'
                  : candleStatus.candles
                    ? 'Chưa có giao dịch trong khung dữ liệu này.'
                    : 'Chưa tải được biểu đồ nến.'}
              </p>
            )}
            <p className="spot-feed-note" role="status">
              {candleStatus?.freshness?.some(
                (feed) => feed.status === 'stale' && feed.sourceUpdatedAt !== null,
              )
                ? 'Dữ liệu nguồn đã cũ · Đang làm mới'
                : candleStatus && (!candleStatus.candles || !candleStatus.trades)
                  ? 'Mất kết nối nguồn nến · Đang thử lại'
                  : live
                    ? 'Đang nghe lượt khớp on-chain'
                    : 'Đang kết nối luồng · Làm mới dự phòng mỗi 5 giây'}
              {Boolean(candles?.length) && ' · Chỉ hiện các kỳ có giao dịch · UTC+7'}
            </p>
          </>
        )}
      </section>
      <aside className="terminal-market-rail" aria-label="Thông tin thị trường">
        {market}
        <section className="panel">
          <h2>Khớp gần đây</h2>
          {trades?.length ? (
            <table className="spot-trades">
              <thead>
                <tr>
                  <th scope="col">Giá</th>
                  <th scope="col">SL (SUI)</th>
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
                      aria-label={`${trade.side === 'buy' ? 'Mua' : 'Bán'} ${spotNumber.format(trade.price)} DBUSDC`}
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
              {!status
                ? 'Đang tải lượt khớp…'
                : trades
                  ? 'Chưa có lượt khớp.'
                  : 'Chưa tải được lượt khớp.'}
            </p>
          )}
          {status && !status.trades && (
            <p className="spot-feed-note" role="status">
              Mất kết nối nguồn khớp · Đang thử lại
            </p>
          )}
        </section>
      </aside>
    </>
  );
}
