'use client';

import Link from 'next/link';
import { useCurrentClient, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState } from 'react';
import { formatUnits } from '../lib/amounts';
import { GAS_BUDGET, getMarket, type MarketId } from '../lib/deepbook';
import {
  prepareBulkCancelOrders,
  prepareCancelOrder,
  priceDecimals,
  readOpenOrders,
  type OpenOrder,
} from '../lib/deepbook-orders';
import type { TradingTransaction } from './use-trading-transaction';
import fundingStyles from './funding-account.module.css';

export function OpenOrders({
  owner,
  manager,
  version,
  now,
  tracker,
  disabled = false,
  marketId = 'SUI_DBUSDC',
  fundingOnly = false,
  onReplace,
}: {
  owner: string;
  manager: string;
  version: number;
  now: number;
  tracker: TradingTransaction;
  disabled?: boolean;
  marketId?: MarketId;
  fundingOnly?: boolean;
  onReplace?: (order: OpenOrder) => void;
}) {
  const client = useCurrentClient();
  const kit = useDAppKit();
  const market = getMarket(marketId);
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof readOpenOrders>>>();
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [review, setReview] = useState<Awaited<ReturnType<typeof prepareCancelOrder>>>();
  const [bulkReview, setBulkReview] =
    useState<Awaited<ReturnType<typeof prepareBulkCancelOrders>>>();
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [preparing, setPreparing] = useState(false);
  const request = useRef(0);
  const lock = useRef(false);
  const busy = disabled || preparing || tracker.busy || tracker.unresolved;
  const snapshotFresh = Boolean(snapshot && now - snapshot.updatedAt < 30_000 && !error);
  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setReview(undefined);
      setBulkReview(undefined);
      try {
        const data = await readOpenOrders(client, owner, manager, marketId);
        if (active) {
          setSnapshot(data);
          setError(false);
          setSelectedOrderIds((ids) =>
            ids.filter((id) =>
              data.orders.some((order) => order.id === id && order.remaining > 0n),
            ),
          );
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [client, owner, manager, marketId, version, refresh]);
  useEffect(() => {
    const generation = request;
    let previous = kit.stores.$connection.get().account;
    const unsubscribe = kit.stores.$connection.subscribe(({ account }) => {
      if (account === previous) return;
      previous = account;
      generation.current++;
      setReview(undefined);
    });
    return () => {
      generation.current++;
      unsubscribe();
    };
  }, [kit]);
  async function preview(orderId: string) {
    if (lock.current || busy) return;
    lock.current = true;
    setPreparing(true);
    setReview(undefined);
    setBulkReview(undefined);
    setMessage('');
    const id = ++request.current;
    try {
      const prepared = await prepareCancelOrder(client, owner, manager, orderId, marketId);
      if (id === request.current && kit.stores.$connection.get().account?.address === owner)
        setReview(prepared);
    } catch (error) {
      if (id === request.current)
        setMessage(
          error instanceof Error && !/https?:/.test(error.message)
            ? error.message
            : 'Không thể chuẩn bị hủy lệnh. Làm mới và thử lại.',
        );
    } finally {
      lock.current = false;
      setPreparing(false);
    }
  }
  async function previewBulkCancel() {
    if (lock.current || busy || !selectedOrderIds.length) return;
    lock.current = true;
    setPreparing(true);
    setReview(undefined);
    setBulkReview(undefined);
    setMessage('');
    const id = ++request.current;
    try {
      const prepared = await prepareBulkCancelOrders(
        client,
        owner,
        manager,
        selectedOrderIds,
        marketId,
      );
      if (id === request.current && kit.stores.$connection.get().account?.address === owner)
        setBulkReview(prepared);
    } catch (error) {
      if (id === request.current)
        setMessage(error instanceof Error ? error.message : 'Không thể mô phỏng hủy nhiều lệnh.');
    } finally {
      lock.current = false;
      setPreparing(false);
    }
  }
  async function sign() {
    if (!review || lock.current || busy) return;
    lock.current = true;
    try {
      await tracker.execute(review);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể yêu cầu ký.');
    } finally {
      lock.current = false;
      setReview(undefined);
    }
  }
  async function signBulkCancel() {
    if (!bulkReview || lock.current || busy) return;
    lock.current = true;
    try {
      await tracker.execute(bulkReview);
      setSelectedOrderIds([]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể yêu cầu ví ký hủy lệnh.');
    } finally {
      lock.current = false;
      setBulkReview(undefined);
    }
  }
  return (
    <div className="limit-ticket" aria-labelledby="open-orders-heading">
      <div className="row">
        <h3 id="open-orders-heading">
          Lệnh mở · {market.base.symbol} / {market.quote.symbol}
        </h3>
        <button
          disabled={loading || preparing || tracker.busy}
          onClick={() => {
            request.current++;
            setRefresh((n) => n + 1);
          }}
        >
          Làm mới lệnh mở
        </button>
      </div>
      {loading ? (
        <p role="status">Đang đọc lệnh mở on-chain…</p>
      ) : error ? (
        <p role="alert">
          {fundingOnly
            ? 'Không đọc được lệnh mở. Làm mới để thử lại; lỗi đọc không đồng nghĩa không có lệnh.'
            : 'Không đọc được lệnh mở. Hãy làm mới; dữ liệu lỗi không có nghĩa là không có lệnh.'}
        </p>
      ) : (
        snapshot && (
          <>
            {fundingOnly ? (
              <div
                className={`${fundingStyles.orderMeta} ${!snapshotFresh ? fundingStyles.stale : ''}`}
              >
                <span>{Math.max(0, Math.floor((now - snapshot.updatedAt) / 1000))} giây trước</span>
                <span>Ảnh chụp on-chain</span>
                {!snapshotFresh && <strong>Dữ liệu cũ · làm mới trước khi hủy</strong>}
              </div>
            ) : (
              <p>
                Cập nhật {Math.max(0, Math.floor((now - snapshot.updatedAt) / 1000))} giây trước
                {now - snapshot.updatedAt > 30000 ? ' · Dữ liệu cũ, hãy làm mới.' : ''}. Đây là ảnh
                chụp on-chain, không tự cập nhật theo thời gian thực.
              </p>
            )}
            {snapshot.orders.length === 0 ? (
              <p className={fundingOnly ? fundingStyles.emptyOrders : undefined}>
                {fundingOnly ? 'Chưa có lệnh mở.' : 'Chưa có lệnh mở cho tài khoản này. '}
                {fundingOnly ? (
                  <Link href={marketId === 'SUI_DBUSDC' ? '/trade' : `/trade?market=${marketId}`}>
                    Mở bàn giao dịch
                  </Link>
                ) : (
                  'Lệnh chưa khớp hết sẽ xuất hiện tại đây.'
                )}
              </p>
            ) : (
              <div className="table-scroll" role="region" aria-label="Lệnh mở" tabIndex={0}>
                <div className="row open-orders-bulk-actions">
                  <button
                    type="button"
                    disabled={!snapshotFresh || busy}
                    onClick={() => {
                      const open = snapshot.orders.filter((order) => order.remaining > 0n);
                      setBulkReview(undefined);
                      setSelectedOrderIds(
                        selectedOrderIds.length === open.length
                          ? []
                          : open.map((order) => order.id),
                      );
                    }}
                  >
                    {snapshot.orders.some((order) => order.remaining > 0n) &&
                    selectedOrderIds.length ===
                      snapshot.orders.filter((order) => order.remaining > 0n).length
                      ? 'Bỏ chọn tất cả'
                      : 'Chọn tất cả lệnh đang mở'}
                  </button>
                  <button
                    type="button"
                    disabled={!snapshotFresh || busy || !selectedOrderIds.length}
                    onClick={previewBulkCancel}
                  >
                    Xem lại hủy {selectedOrderIds.length} lệnh
                  </button>
                </div>
                <table className="orders-table">
                  <caption>Lệnh chờ và phần đã khớp</caption>
                  <thead>
                    <tr>
                      <th scope="col">Lệnh / Chiều</th>
                      <th scope="col">Chọn</th>
                      <th scope="col">Giá {market.quote.symbol}</th>
                      <th scope="col">Số lượng {market.base.symbol}</th>
                      <th scope="col">Đã khớp {market.base.symbol}</th>
                      <th scope="col">Còn lại {market.base.symbol}</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.orders.map((order) => (
                      <tr key={order.id}>
                        <th scope="row">
                          <span>{order.side === 'buy' ? 'Mua' : 'Bán'}</span>
                          <br />
                          <details className="order-drilldown">
                            <summary>Chi tiết lệnh</summary>
                            <span className="mono order-id">{order.id}</span>
                            <p>
                              Đặt {formatUnits(order.quantity, 9)} SUI · Khớp{' '}
                              {formatUnits(order.filled, 9)} SUI · Còn{' '}
                              {formatUnits(order.remaining, 9)} SUI
                            </p>
                            <p>Chưa có dữ liệu từng lần khớp và phí.</p>
                            <a
                              href={`https://suiscan.xyz/testnet/object/${manager}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Tài khoản trên Explorer
                            </a>
                          </details>
                        </th>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Chọn lệnh ${order.id} để hủy`}
                            checked={selectedOrderIds.includes(order.id)}
                            disabled={!snapshotFresh || busy || order.remaining === 0n}
                            onChange={(event) => {
                              setBulkReview(undefined);
                              setSelectedOrderIds((ids) =>
                                event.target.checked
                                  ? [...new Set([...ids, order.id])]
                                  : ids.filter((id) => id !== order.id),
                              );
                            }}
                          />
                        </td>
                        <td>{formatUnits(order.price, priceDecimals(marketId))}</td>
                        <td>{formatUnits(order.quantity, market.base.decimals)}</td>
                        <td>{formatUnits(order.filled, market.base.decimals)}</td>
                        <td>{formatUnits(order.remaining, market.base.decimals)}</td>
                        <td>
                          {now >= order.expiration
                            ? 'Hết hạn'
                            : order.filled > 0n
                              ? 'Khớp một phần'
                              : 'Đang chờ'}
                        </td>
                        <td>
                          <div className="row open-order-actions">
                            {onReplace && order.remaining > 0n && (
                              <button
                                type="button"
                                disabled={busy || !snapshotFresh}
                                onClick={() => onReplace(order)}
                              >
                                Sửa / thay thế
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy || !snapshotFresh || order.remaining === 0n}
                              aria-label={`Xem lại hủy lệnh ${order.id}`}
                              onClick={() => preview(order.id)}
                            >
                              Hủy lệnh
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )
      )}
      {message && <p role="alert">{message}</p>}
      {review && (
        <div className="review" aria-label="Xem lại hủy lệnh">
          <h3>Hủy lệnh {review.order.side === 'buy' ? 'Mua' : 'Bán'} · Sui Testnet</h3>
          <p className="mono address">
            Order ID: {review.order.id}
            <br />
            Manager ID: {review.manager}
            <br />
            Ví sở hữu: {owner}
          </p>
          <p>
            Giá: {formatUnits(review.order.price, priceDecimals(marketId))} {market.quote.symbol}/
            {market.base.symbol} · Còn lại:{' '}
            {formatUnits(review.order.remaining, market.base.decimals)} {market.base.symbol} · Đã
            khớp: {formatUnits(review.order.filled, market.base.decimals)} {market.base.symbol}.
          </p>
          <p>
            Chỉ hủy phần chưa khớp. Tiền đã quyết toán được thu về BalanceManager; không tự rút về
            ví. Lệnh có thể khớp thêm trước khi giao dịch hủy được xác nhận.
          </p>
          <p>
            Gas mô phỏng: {formatUnits(review.gasEstimate, 9)} SUI · Giới hạn gas:{' '}
            {formatUnits(GAS_BUDGET, 9)} SUI. Không có phí đặt lệnh mới.
          </p>
          <p>
            {now >= review.expiresAt
              ? 'Bản xem lại hết hạn. Chuẩn bị hủy lại.'
              : 'Kiểm tra Order ID trước khi mở ví ký.'}
          </p>
          <div className="row">
            <button disabled={busy || now >= review.expiresAt} onClick={sign}>
              Xác nhận hủy lệnh & ký
            </button>
            <button disabled={preparing || tracker.busy} onClick={() => setReview(undefined)}>
              Giữ lệnh mở
            </button>
          </div>
        </div>
      )}
      {bulkReview && (
        <div className="review" aria-label="Xem lại hủy nhiều lệnh">
          <h3>Hủy {bulkReview.orders.length} lệnh · Sui Testnet</h3>
          <p>
            Lệnh được hủy trong một giao dịch nguyên tử. Nếu mô phỏng thất bại, không lệnh nào bị
            hủy.
          </p>
          <ul>
            {bulkReview.orders.map((order) => (
              <li key={order.id}>
                {order.side === 'buy' ? 'Mua' : 'Bán'} {market.base.symbol} #{order.id} · còn{' '}
                {formatUnits(order.remaining, market.base.decimals)} {market.base.symbol}
              </li>
            ))}
          </ul>
          <p>
            Gas mô phỏng: {formatUnits(bulkReview.gasEstimate, 9)} SUI · Giới hạn gas:{' '}
            {formatUnits(GAS_BUDGET, 9)} SUI.
          </p>
          <p>
            {now >= bulkReview.expiresAt
              ? 'Bản xem lại hết hạn. Mô phỏng lại trước khi ký.'
              : 'Kiểm tra danh sách trước khi mở ví ký.'}
          </p>
          <div className="row">
            <button disabled={busy || now >= bulkReview.expiresAt} onClick={signBulkCancel}>
              Ký hủy {bulkReview.orders.length} lệnh
            </button>
            <button
              type="button"
              disabled={preparing || tracker.busy}
              onClick={() => setBulkReview(undefined)}
            >
              Quay lại
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
