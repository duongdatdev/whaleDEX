'use client';

import { useEffect, useState } from 'react';
import { spotHistoryResponseSchema } from '@whaledex/shared';
import { getMarket, type MarketId } from '../lib/deepbook';
import {
  historyDays,
  historyLimit,
  spotOrderStatus,
  type SpotAccountHistory,
} from '../lib/spot-account-history';

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 10 });
const date = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function FillList({
  fills,
  baseSymbol,
  quoteSymbol,
}: {
  fills: SpotAccountHistory['fills'];
  baseSymbol: string;
  quoteSymbol: string;
}) {
  return (
    <ul>
      {fills.map((fill) => (
        <li key={fill.id}>
          <time dateTime={new Date(fill.time).toISOString()}>{date.format(fill.time)}</time>
          {' · '}
          {fill.side} {number.format(fill.size)} {baseSymbol} × {number.format(fill.price)}{' '}
          {quoteSymbol}
          {' · '}
          {fill.role === 'maker' ? 'Maker' : 'Taker'}
          {' · Phí '}
          {number.format(fill.fee)} {fill.feeInDeep ? 'DEEP' : 'theo cặp'}
          {' · '}
          <a
            href={`https://suiscan.xyz/testnet/tx/${fill.digest}`}
            target="_blank"
            rel="noreferrer"
          >
            Sui Explorer
          </a>
        </li>
      ))}
    </ul>
  );
}

export function SpotAccountHistoryPanel({
  owner,
  manager,
  marketId = 'SUI_DBUSDC',
  version,
  view,
}: {
  owner: string;
  manager: string;
  marketId?: MarketId;
  version: number;
  view: 'Lịch sử lệnh' | 'Lịch sử khớp';
}) {
  const market = getMarket(marketId);
  const [history, setHistory] = useState<SpotAccountHistory>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch(
          `/api/spot-account-history?manager=${encodeURIComponent(manager)}&owner=${encodeURIComponent(owner)}&market=${marketId}`,
          {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
          },
        );
        if (!response.ok) throw new Error('History unavailable');
        const data = spotHistoryResponseSchema.parse(await response.json());
        if (controller.signal.aborted) return;
        setHistory(data);
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 15000);
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [owner, manager, marketId, retry, version]);

  return (
    <>
      <p>
        DeepBook Testnet · {market.base.symbol}/{market.quote.symbol} · BalanceManager đang chọn ·
        UTC+7
      </p>
      <p>
        Tối đa {historyLimit} bản ghi mỗi nguồn trong {historyDays} ngày. Indexer có thể cập nhật
        trễ.
      </p>
      {error && (
        <p role="alert">
          Không cập nhật được lịch sử. {history && 'Đang hiển thị bản đã tải. '}{' '}
          <button type="button" onClick={() => setRetry((count) => count + 1)}>
            Thử lại
          </button>
        </p>
      )}
      {!history && !error && <p role="status">Đang đọc lịch sử từ DeepBook…</p>}
      {history &&
        (view === 'Lịch sử khớp' ? (
          history.fills.length ? (
            <FillList
              fills={history.fills}
              baseSymbol={market.base.symbol}
              quoteSymbol={market.quote.symbol}
            />
          ) : (
            <p>Chưa có lượt khớp trong phạm vi dữ liệu.</p>
          )
        ) : history.orders.length ? (
          history.orders.map((order) => {
            const fills = history.fills.filter((fill) => fill.order === order.order_id);
            const size = fills.reduce((sum, fill) => sum + Math.round(fill.size * 1e9), 0);
            const average =
              size > 0 && size === Math.round(order.filled_quantity * 1e9)
                ? fills.reduce((sum, fill) => sum + fill.quote, 0) / (size / 1e9)
                : undefined;
            const canceled = ['canceled', 'cancelled'].includes(order.current_status.toLowerCase());
            return (
              <details key={order.order_id} className="order-drilldown">
                <summary>
                  {date.format(order.last_updated_at)} · {order.type === 'buy' ? 'Mua' : 'Bán'} ·{' '}
                  {spotOrderStatus(order)}
                  {' · '}
                  {number.format(order.filled_quantity)}/{number.format(order.original_quantity)}{' '}
                  {market.base.symbol}
                </summary>
                <p className="address">Mã lệnh: {order.order_id}</p>
                <dl className="order-details">
                  <div>
                    <dt>Giá lệnh</dt>
                    <dd>
                      {number.format(order.price)} {market.quote.symbol}
                    </dd>
                  </div>
                  <div>
                    <dt>{canceled ? 'Đã hủy' : 'Chưa khớp'}</dt>
                    <dd>
                      {number.format(order.remaining_quantity)} {market.base.symbol}
                    </dd>
                  </div>
                  {average !== undefined && (
                    <div>
                      <dt>Giá khớp trung bình</dt>
                      <dd>
                        {number.format(average)} {market.quote.symbol}
                      </dd>
                    </div>
                  )}
                </dl>
                {fills.length ? (
                  <FillList
                    fills={fills}
                    baseSymbol={market.base.symbol}
                    quoteSymbol={market.quote.symbol}
                  />
                ) : (
                  order.filled_quantity > 0 && <p>Chưa có chi tiết khớp trong phạm vi dữ liệu.</p>
                )}
              </details>
            );
          })
        ) : (
          <p>Chưa có lệnh trong phạm vi dữ liệu.</p>
        ))}
    </>
  );
}
