'use client';

import { useCurrentAccount, useCurrentNetwork, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState } from 'react';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { formatUnits } from '../lib/amounts';
import { MARKET } from '../lib/deepbook';
import {
  prepareCancelOrder,
  readOpenOrders,
  type OpenOrderSnapshot,
  type PreparedCancelOrder,
} from '../lib/open-orders';

const STORAGE_PREFIX = 'whaledex:testnet:last-cancel:v1';
const UNRESOLVED_STATUSES = ['awaiting-signature', 'submitted', 'unknown'] as const;
const STATUS_LABEL = {
  'awaiting-signature': 'Đang chờ bạn ký trong ví',
  submitted: 'Đã gửi, đang chờ xác nhận on-chain',
  confirmed: 'Giao dịch hủy đã xác nhận; đang làm mới lệnh và số dư.',
  failed: 'Giao dịch hủy thất bại; hãy làm mới trạng thái lệnh trước khi thử lại.',
  rejected: 'Bạn đã từ chối ký; giao dịch chưa được gửi',
  unknown: 'Chưa xác định được kết quả. Hãy kiểm tra digest trước khi thử tiếp.',
} as const;

type CancelStatus = keyof typeof STATUS_LABEL;
type CancelRecord = {
  digest: string;
  owner: string;
  managerId: string;
  orderId: string;
  status: CancelStatus;
};
type OrderSnapshot = {
  owner: string;
  managerId: string;
  requestKey: string;
  updatedAt: number;
  orders: OpenOrderSnapshot[];
};
type LoadState = { requestKey: string; error?: string };
type CancelReview = {
  owner: string;
  managerId: string;
  requestKey: string;
  order: OpenOrderSnapshot;
  prepared: PreparedCancelOrder;
  preparedAt: number;
};

function storageKey(owner: string, managerId: string) {
  return `${STORAGE_PREFIX}:${owner.toLowerCase()}:${managerId.toLowerCase()}`;
}

function restoreRecord(owner: string, managerId: string): CancelRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey(owner, managerId)) ?? 'null');
    if (
      !value ||
      value.owner?.toLowerCase() !== owner.toLowerCase() ||
      value.managerId?.toLowerCase() !== managerId.toLowerCase() ||
      typeof value.orderId !== 'string' ||
      !/^\d+$/.test(value.orderId) ||
      !/^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(value.digest) ||
      !Object.hasOwn(STATUS_LABEL, value.status)
    ) {
      return null;
    }
    return {
      ...value,
      status: value.status === 'awaiting-signature' ? 'unknown' : value.status,
    } as CancelRecord;
  } catch {
    return null;
  }
}

function formatAmount(amount: bigint, decimals: number) {
  const [whole = '0', fraction = ''] = formatUnits(amount, decimals).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const trimmedFraction = fraction.replace(/0+$/, '');
  return `${grouped}${trimmedFraction ? `,${trimmedFraction}` : ''}`;
}

function shortenId(id: string) {
  return id.length > 18 ? `${id.slice(0, 10)}…${id.slice(-6)}` : id;
}

function isUnresolved(status: CancelStatus) {
  return UNRESOLVED_STATUSES.some((unresolvedStatus) => unresolvedStatus === status);
}

export function OpenOrdersPanel({
  client,
  owner,
  managerId,
  balanceRefreshVersion,
  onConfirmed,
}: {
  client: SuiGrpcClient;
  owner: string;
  managerId: string;
  balanceRefreshVersion: number;
  onConfirmed: () => void;
}) {
  const account = useCurrentAccount();
  const network = useCurrentNetwork();
  const kit = useDAppKit();
  const supported =
    account?.address.toLowerCase() === owner.toLowerCase() &&
    account.chains.includes('sui:testnet') &&
    network === 'testnet' &&
    client.network === 'testnet';
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [snapshot, setSnapshot] = useState<OrderSnapshot>();
  const [loadState, setLoadState] = useState<LoadState>();
  const [record, setRecord] = useState<CancelRecord | null>(null);
  const [review, setReview] = useState<CancelReview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lock = useRef(false);
  const loadRequest = useRef(0);
  const actionRequest = useRef(0);

  const identityKey = storageKey(owner, managerId);
  const requestKey = `${identityKey}:${balanceRefreshVersion}:${refreshVersion}`;
  const currentRecord = record;
  const unresolved = currentRecord ? isUnresolved(currentRecord.status) : false;
  const currentLoad = loadState?.requestKey === requestKey ? loadState : undefined;
  const visibleSnapshot =
    snapshot?.owner.toLowerCase() === owner.toLowerCase() &&
    snapshot.managerId.toLowerCase() === managerId.toLowerCase()
      ? snapshot
      : undefined;
  const currentReview = review?.requestKey === requestKey ? review : undefined;
  const snapshotFresh = Boolean(
    visibleSnapshot &&
    visibleSnapshot.requestKey === requestKey &&
    now - visibleSnapshot.updatedAt < 30_000 &&
    !currentLoad?.error,
  );
  const loading = currentLoad === undefined;
  const snapshotAgeSeconds = visibleSnapshot
    ? Math.max(0, Math.floor((now - visibleSnapshot.updatedAt) / 1000))
    : 0;
  const isReviewFresh = Boolean(
    currentReview &&
    currentReview.owner.toLowerCase() === owner.toLowerCase() &&
    currentReview.managerId.toLowerCase() === managerId.toLowerCase() &&
    now - currentReview.preparedAt < 30_000,
  );

  function saveRecord(next: CancelRecord) {
    setRecord(next);
    try {
      window.localStorage.setItem(identityKey, JSON.stringify(next));
    } catch {
      // Keep the digest visible for this session if browser storage is unavailable.
    }
  }

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) setRecord(restoreRecord(owner, managerId));
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [identityKey, managerId, owner]);

  useEffect(() => {
    if (!supported) return;
    let active = true;
    const id = ++loadRequest.current;
    readOpenOrders(client, owner, managerId)
      .then((orders) => {
        if (!active || loadRequest.current !== id) return;
        setSnapshot({ owner, managerId, requestKey, updatedAt: Date.now(), orders });
        setLoadState({ requestKey });
      })
      .catch(() => {
        if (!active || loadRequest.current !== id) return;
        setLoadState({
          requestKey,
          error: 'Không thể đọc open orders từ Sui Testnet. Hãy kiểm tra mạng rồi tải lại.',
        });
      });
    return () => {
      active = false;
    };
  }, [client, managerId, owner, requestKey, supported]);

  useEffect(() => {
    if (!visibleSnapshot) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [visibleSnapshot]);

  async function prepareReview(order: OpenOrderSnapshot) {
    if (!supported || !snapshotFresh || busy || unresolved || lock.current) return;
    lock.current = true;
    const id = ++actionRequest.current;
    setBusy(true);
    setError('');
    setReview(undefined);
    const expectedRequestKey = requestKey;
    try {
      const prepared = await prepareCancelOrder(client, owner, managerId, order.orderId);
      const active = kit.stores.$connection.get().account;
      if (
        actionRequest.current === id &&
        expectedRequestKey === requestKey &&
        active?.address.toLowerCase() === owner.toLowerCase() &&
        kit.stores.$currentNetwork.get() === 'testnet' &&
        client.network === 'testnet'
      ) {
        setReview({
          owner,
          managerId,
          requestKey,
          order: prepared.order,
          prepared,
          preparedAt: now,
        });
      }
    } catch (caught) {
      if (actionRequest.current === id) {
        setError(
          caught instanceof Error && !/https?:/.test(caught.message)
            ? caught.message
            : 'Không thể mô phỏng hủy lệnh. Tải lại open orders rồi thử lại.',
        );
      }
    } finally {
      if (actionRequest.current === id) {
        lock.current = false;
        setBusy(false);
      }
    }
  }

  async function resolveTransaction(tx: CancelRecord) {
    try {
      const result = await client.core.waitForTransaction({ digest: tx.digest, timeout: 20_000 });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome || outcome.digest !== tx.digest) throw new Error('Invalid transaction response');
      const next = {
        ...tx,
        status: result.FailedTransaction ? 'failed' : 'confirmed',
      } as CancelRecord;
      saveRecord(next);
      setRefreshVersion((version) => version + 1);
      if (!result.FailedTransaction) onConfirmed();
    } catch {
      saveRecord({ ...tx, status: 'unknown' });
    }
  }

  async function signReviewedCancel() {
    if (!currentReview || !isReviewFresh || !supported || busy || unresolved || lock.current) {
      if (currentReview && !isReviewFresh) {
        setReview(undefined);
        setError('Bản mô phỏng đã cũ. Làm mới lệnh rồi xem lại thao tác hủy.');
      }
      return;
    }
    const active = kit.stores.$connection.get().account;
    if (
      !active ||
      active.address.toLowerCase() !== owner.toLowerCase() ||
      !active.chains.includes('sui:testnet') ||
      kit.stores.$currentNetwork.get() !== 'testnet' ||
      client.network !== 'testnet'
    ) {
      setReview(undefined);
      setError('Ví hoặc mạng đã đổi. Kết nối lại Sui Testnet rồi làm mới open orders.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    let pending: CancelRecord | undefined;
    try {
      pending = {
        digest: currentReview.prepared.digest,
        owner,
        managerId,
        orderId: currentReview.order.orderId,
        status: 'awaiting-signature',
      };
      saveRecord(pending);
      const result = await kit.signAndExecuteTransaction({
        transaction: currentReview.prepared.transaction,
        account: active,
        network: 'testnet',
      });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome) throw new Error('Không nhận được kết quả gửi giao dịch.');
      pending = { ...pending, digest: outcome.digest, status: 'submitted' };
      saveRecord(pending);
      setReview(undefined);
      await resolveTransaction(pending);
    } catch (caught) {
      if (pending) {
        const rejected =
          typeof caught === 'object' &&
          caught !== null &&
          'code' in caught &&
          (caught.code === 4001 || caught.code === 4001000);
        saveRecord({ ...pending, status: rejected ? 'rejected' : 'unknown' });
        setReview(undefined);
      } else {
        setError(caught instanceof Error ? caught.message : 'Không thể yêu cầu ví ký hủy lệnh.');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function checkDigest() {
    if (!currentRecord || checking || lock.current) return;
    setChecking(true);
    try {
      await resolveTransaction(currentRecord);
    } finally {
      setChecking(false);
    }
  }

  function refreshOrders() {
    if (busy) return;
    setError('');
    setReview(undefined);
    setRefreshVersion((version) => version + 1);
  }

  return (
    <section className="panel open-orders-panel" aria-labelledby="open-orders-heading">
      <div className="open-orders-panel__heading">
        <div>
          <p className="panel-kicker">Sui Testnet · DeepBookV3</p>
          <h2 id="open-orders-heading">Lệnh đang mở</h2>
          <p className="open-orders-panel__intro">
            Lệnh và lượng đã khớp được đọc trực tiếp từ pool SUI/DBUSDC.
          </p>
        </div>
        <button
          className="wallet-secondary-action"
          type="button"
          onClick={refreshOrders}
          disabled={busy || loading}
        >
          {loading ? 'Đang tải lệnh…' : 'Làm mới lệnh'}
        </button>
      </div>

      <p className="mono open-orders-panel__manager" title={managerId}>
        BalanceManager: {shortenId(managerId)}
      </p>

      {error && (
        <p className="wallet-error" role="alert">
          {error}
        </p>
      )}
      {currentLoad?.error && (
        <p className="wallet-error" role="alert">
          {currentLoad.error}
        </p>
      )}
      {visibleSnapshot && (
        <p
          className="open-orders-panel__freshness"
          data-state={snapshotFresh ? 'fresh' : 'stale'}
          role="status"
          aria-live="polite"
        >
          {snapshotFresh
            ? `Cập nhật ${snapshotAgeSeconds} giây trước`
            : `Dữ liệu cũ · cập nhật ${snapshotAgeSeconds} giây trước. Tải lại trước khi hủy.`}
        </p>
      )}
      {!visibleSnapshot && loading && (
        <p className="open-orders-panel__empty" role="status" aria-live="polite">
          Đang tải lệnh từ DeepBook…
        </p>
      )}
      {!visibleSnapshot && currentLoad?.error && (
        <button
          className="wallet-secondary-action"
          type="button"
          onClick={refreshOrders}
          disabled={loading}
        >
          Thử tải lại
        </button>
      )}
      {visibleSnapshot && visibleSnapshot.orders.length === 0 && (
        <p className="open-orders-panel__empty" role="status">
          {snapshotFresh
            ? 'Không có lệnh mở trong BalanceManager này.'
            : 'Danh sách cũ không có lệnh mở. Tải lại để kiểm tra trạng thái hiện tại.'}
        </p>
      )}
      {visibleSnapshot && visibleSnapshot.orders.length > 0 && (
        <ul className="open-orders-list" aria-label="Lệnh mở theo BalanceManager">
          {visibleSnapshot.orders.map((order) => (
            <li className="open-order-card" key={order.orderId}>
              <div className="open-order-card__heading">
                <div className="open-order-card__badges">
                  <span className="open-order-card__side" data-side={order.side}>
                    {order.side === 'buy' ? 'Mua' : 'Bán'} SUI
                  </span>
                  <span className="open-order-card__status" data-status={order.status}>
                    {order.status === 'partially-filled'
                      ? 'Khớp một phần'
                      : order.status === 'filled'
                        ? 'Đã khớp hết'
                        : 'Đang mở'}
                  </span>
                </div>
                <code className="mono open-order-card__id" title={order.orderId}>
                  #{shortenId(order.orderId)}
                </code>
              </div>

              <dl className="open-order-card__details">
                <div>
                  <dt>Giá</dt>
                  <dd className="mono">
                    {formatAmount(order.price, MARKET.quote.decimals)} DBUSDC
                  </dd>
                </div>
                <div>
                  <dt>Số lượng</dt>
                  <dd className="mono">{formatAmount(order.quantity, MARKET.base.decimals)} SUI</dd>
                </div>
                <div>
                  <dt>Đã khớp</dt>
                  <dd className="mono">
                    {formatAmount(order.filledQuantity, MARKET.base.decimals)} SUI
                  </dd>
                </div>
                <div>
                  <dt>Còn lại</dt>
                  <dd className="mono">
                    {formatAmount(order.remainingQuantity, MARKET.base.decimals)} SUI
                  </dd>
                </div>
              </dl>

              <button
                className="open-order-card__cancel"
                type="button"
                onClick={() => prepareReview(order)}
                disabled={
                  !supported ||
                  !snapshotFresh ||
                  busy ||
                  unresolved ||
                  order.remainingQuantity === 0n
                }
              >
                {busy ? 'Đang mô phỏng…' : 'Xem lại hủy lệnh'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {currentReview && (
        <section className="open-orders-review" aria-labelledby="open-orders-review-heading">
          <h3 id="open-orders-review-heading">Xem lại thao tác hủy</h3>
          <dl>
            <div>
              <dt>Mạng</dt>
              <dd>Sui Testnet · DeepBookV3</dd>
            </div>
            <div>
              <dt>Lệnh</dt>
              <dd>
                {currentReview.order.side === 'buy' ? 'Mua' : 'Bán'} SUI · #
                {shortenId(currentReview.order.orderId)}
              </dd>
            </div>
            <div>
              <dt>Lượng còn lại</dt>
              <dd>
                {formatAmount(currentReview.order.remainingQuantity, MARKET.base.decimals)} SUI
              </dd>
            </div>
            <div>
              <dt>BalanceManager</dt>
              <dd className="mono">{shortenId(currentReview.managerId)}</dd>
            </div>
            <div>
              <dt>Gas mô phỏng</dt>
              <dd>{formatAmount(currentReview.prepared.gasEstimate, 9)} SUI</dd>
            </div>
          </dl>
          {!isReviewFresh && (
            <p className="wallet-error" role="alert">
              Bản mô phỏng đã cũ. Tải lại lệnh rồi xem lại thao tác hủy.
            </p>
          )}
          <p className="open-orders-review__hint">
            Ví sẽ yêu cầu ký. Trạng thái lệnh và số dư chỉ cập nhật sau khi kiểm tra giao dịch
            on-chain.
          </p>
          <div className="open-orders-review__actions">
            <button
              className="open-order-card__cancel"
              type="button"
              disabled={busy || unresolved || !supported || !isReviewFresh}
              onClick={signReviewedCancel}
            >
              {busy ? 'Đang chờ ví…' : 'Ký hủy trong ví'}
            </button>
            <button
              className="wallet-secondary-action"
              type="button"
              disabled={busy}
              onClick={() => setReview(undefined)}
            >
              Quay lại
            </button>
          </div>
        </section>
      )}

      {currentRecord && (
        <section
          className="open-orders-tx-status"
          aria-labelledby="open-orders-tx-heading"
          aria-live="polite"
          data-state={currentRecord.status}
        >
          <h3 id="open-orders-tx-heading">Giao dịch hủy gần nhất</h3>
          <p>{STATUS_LABEL[currentRecord.status]}</p>
          <p className="mono">Order #{shortenId(currentRecord.orderId)}</p>
          {currentRecord.status !== 'rejected' && currentRecord.status !== 'awaiting-signature' && (
            <a
              className="mono open-orders-tx-status__digest"
              href={`https://suiscan.xyz/testnet/tx/${currentRecord.digest}`}
              target="_blank"
              rel="noreferrer"
            >
              {currentRecord.digest} ↗
            </a>
          )}
          {isUnresolved(currentRecord.status) && (
            <button
              className="wallet-secondary-action"
              type="button"
              disabled={checking || busy}
              onClick={checkDigest}
            >
              {checking ? 'Đang kiểm tra…' : 'Kiểm tra digest'}
            </button>
          )}
        </section>
      )}
    </section>
  );
}
