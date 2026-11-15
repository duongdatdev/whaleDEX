'use client';

import { useCurrentAccount, useCurrentNetwork, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { formatUnits } from '../lib/amounts';
import { MARKET } from '../lib/deepbook';
import {
  prepareLimitOrder,
  type LimitOrderSide,
  type LimitOrderTimeInForce,
  type PreparedLimitOrder,
} from '../lib/limit-order';

const STORAGE_PREFIX = 'whaledex:testnet:last-limit-order:v1';
const ORDER_STATUSES = [
  'awaiting-signature',
  'submitted',
  'confirmed',
  'failed',
  'rejected',
  'unknown',
] as const;
const UNRESOLVED_STATUSES = ['awaiting-signature', 'submitted', 'unknown'] as const;
const TIME_IN_FORCE_LABELS: Record<LimitOrderTimeInForce, string> = {
  GTC: 'GTC · giữ đến khi khớp hoặc hủy',
  IOC: 'IOC · khớp ngay, hủy phần còn lại',
  FOK: 'FOK · khớp toàn bộ ngay hoặc hủy',
  POST_ONLY: 'Post-only · chỉ maker, từ chối nếu giao cắt',
};
const STATUS_LABELS = {
  'awaiting-signature': 'Đang chờ bạn ký đặt lệnh trong ví',
  submitted: 'Đã gửi lệnh, đang chờ xác nhận on-chain',
  confirmed: 'Lệnh limit đã xác nhận on-chain.',
  failed: 'Giao dịch đặt lệnh thất bại on-chain.',
  rejected: 'Bạn đã từ chối ký; lệnh chưa được gửi',
  unknown: 'Chưa xác định kết quả. Hãy kiểm tra digest trước khi đặt lệnh khác.',
} as const;

type OrderStatus = (typeof ORDER_STATUSES)[number];
type LimitOrderRecord = {
  owner: string;
  managerId: string;
  digest: string;
  clientOrderId: string;
  side: LimitOrderSide;
  price: string;
  quantity: string;
  timeInForce: LimitOrderTimeInForce;
  status: OrderStatus;
};
type OrderReview = {
  owner: string;
  managerId: string;
  inputKey: string;
  prepared: PreparedLimitOrder;
  preparedAt: number;
};

function storageKey(owner: string, managerId: string) {
  return `${STORAGE_PREFIX}:${owner.toLowerCase()}:${managerId.toLowerCase()}`;
}

function restoreRecord(owner: string, managerId: string): LimitOrderRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey(owner, managerId)) ?? 'null');
    if (
      !value ||
      value.owner?.toLowerCase() !== owner.toLowerCase() ||
      value.managerId?.toLowerCase() !== managerId.toLowerCase() ||
      !/^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(value.digest) ||
      typeof value.clientOrderId !== 'string' ||
      !/^\d+$/.test(value.clientOrderId) ||
      !['buy', 'sell'].includes(value.side) ||
      typeof value.price !== 'string' ||
      typeof value.quantity !== 'string' ||
      !Object.hasOwn(TIME_IN_FORCE_LABELS, value.timeInForce) ||
      !ORDER_STATUSES.includes(value.status)
    ) {
      return null;
    }
    return {
      ...value,
      status: value.status === 'awaiting-signature' ? 'unknown' : value.status,
    } as LimitOrderRecord;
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

function formatFeeRate(rate: bigint) {
  return `${formatUnits(rate * 100n, 9).replace('.', ',')}%`;
}

function isUnresolved(status: OrderStatus) {
  return UNRESOLVED_STATUSES.some((unresolvedStatus) => unresolvedStatus === status);
}

function isWalletRejection(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 4001 || error.code === 4001000)
  );
}

export function LimitOrderPanel({
  client,
  owner,
  managerId,
  onConfirmed,
}: {
  client: SuiGrpcClient;
  owner: string;
  managerId: string;
  onConfirmed: () => void;
}) {
  const account = useCurrentAccount();
  const network = useCurrentNetwork();
  const kit = useDAppKit();
  const [side, setSide] = useState<LimitOrderSide>('buy');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [timeInForce, setTimeInForce] = useState<LimitOrderTimeInForce>('GTC');
  const [review, setReview] = useState<OrderReview>();
  const [record, setRecord] = useState<LimitOrderRecord | null>();
  const [recordLoaded, setRecordLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(0);
  const lock = useRef(false);
  const request = useRef(0);
  const clientOrderSequence = useRef(0);

  const supported =
    account?.address.toLowerCase() === owner.toLowerCase() &&
    account.chains.includes('sui:testnet') &&
    network === 'testnet' &&
    client.network === 'testnet';
  const identityKey = storageKey(owner, managerId);
  const inputKey = [
    identityKey,
    account?.address.toLowerCase() ?? 'disconnected',
    network,
    client.network,
    side,
    price,
    quantity,
    timeInForce,
  ].join(':');
  const currentReview = review?.inputKey === inputKey ? review : undefined;
  const reviewFresh = Boolean(
    currentReview && (now === 0 || now < currentReview.preparedAt + 30_000),
  );
  const unresolved = record ? isUnresolved(record.status) : false;

  function saveRecord(next: LimitOrderRecord) {
    setRecord(next);
    try {
      window.localStorage.setItem(identityKey, JSON.stringify(next));
    } catch {
      // Keep the digest available for the current session when storage is disabled.
    }
  }

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setRecord(restoreRecord(owner, managerId));
      setRecordLoaded(true);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [identityKey, managerId, owner]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let previousAccount = kit.stores.$connection.get().account;
    let previousNetwork = kit.stores.$currentNetwork.get();
    const stopConnection = kit.stores.$connection.subscribe(({ account: nextAccount }) => {
      if (nextAccount === previousAccount) return;
      previousAccount = nextAccount;
      request.current++;
      setReview(undefined);
      setError('Tài khoản ví đã đổi. Nhập lại hoặc kiểm tra lệnh trước khi tiếp tục.');
    });
    const stopNetwork = kit.stores.$currentNetwork.subscribe((nextNetwork) => {
      if (nextNetwork === previousNetwork) return;
      previousNetwork = nextNetwork;
      request.current++;
      setReview(undefined);
      setError('Mạng đã đổi. Chỉ ký giao dịch trên Sui Testnet.');
    });
    return () => {
      stopConnection();
      stopNetwork();
    };
  }, [kit]);

  function invalidateReview() {
    request.current++;
    setReview(undefined);
    setError('');
  }

  async function prepareReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || !supported || !recordLoaded || unresolved || busy || lock.current) return;

    lock.current = true;
    setBusy(true);
    setError('');
    setReview(undefined);
    const id = ++request.current;
    const requestedPrice = price.trim();
    const requestedQuantity = quantity.trim();
    clientOrderSequence.current = (clientOrderSequence.current + 1) % 1_000;
    const clientOrderId = `${Date.now()}${String(clientOrderSequence.current).padStart(3, '0')}`;
    const requestedInputKey = inputKey;

    try {
      const prepared = await prepareLimitOrder(client, {
        owner: account.address,
        managerId,
        side,
        price: requestedPrice,
        quantity: requestedQuantity,
        clientOrderId,
        timeInForce,
      });
      const active = kit.stores.$connection.get().account;
      if (
        request.current === id &&
        requestedInputKey === inputKey &&
        active?.address.toLowerCase() === owner.toLowerCase() &&
        kit.stores.$currentNetwork.get() === 'testnet' &&
        client.network === 'testnet'
      ) {
        setReview({
          owner,
          managerId,
          inputKey,
          prepared,
          preparedAt: Date.now(),
        });
      }
    } catch (caught) {
      if (request.current === id) {
        setError(
          caught instanceof Error && !/https?:/.test(caught.message)
            ? caught.message
            : 'Không thể mô phỏng lệnh. Kiểm tra kết nối Testnet rồi thử lại.',
        );
      }
    } finally {
      if (request.current === id) {
        lock.current = false;
        setBusy(false);
      }
    }
  }

  async function resolveTransaction(tx: LimitOrderRecord) {
    try {
      const result = await client.core.waitForTransaction({ digest: tx.digest, timeout: 20_000 });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome || outcome.digest !== tx.digest) throw new Error('Invalid transaction response');
      const next = {
        ...tx,
        status: result.FailedTransaction ? 'failed' : 'confirmed',
      } as LimitOrderRecord;
      saveRecord(next);
      if (!result.FailedTransaction) onConfirmed();
    } catch {
      saveRecord({ ...tx, status: 'unknown' });
    }
  }

  async function submitOrder() {
    if (
      !currentReview ||
      !reviewFresh ||
      !account ||
      !supported ||
      busy ||
      unresolved ||
      lock.current
    ) {
      if (currentReview && !reviewFresh) {
        setReview(undefined);
        setError('Bản mô phỏng đã cũ. Hãy mô phỏng lại lệnh trước khi ký.');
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
      setError('Ví hoặc mạng đã đổi. Kết nối lại Sui Testnet rồi mô phỏng lệnh mới.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    let pending: LimitOrderRecord | undefined;
    try {
      pending = {
        owner,
        managerId,
        digest: currentReview.prepared.digest,
        clientOrderId: currentReview.prepared.clientOrderId,
        side: currentReview.prepared.side,
        price: formatUnits(currentReview.prepared.price, MARKET.quote.decimals),
        quantity: formatUnits(currentReview.prepared.quantity, MARKET.base.decimals),
        timeInForce: currentReview.prepared.timeInForce,
        status: 'awaiting-signature',
      };
      saveRecord(pending);
      const result = await kit.signAndExecuteTransaction({
        transaction: currentReview.prepared.transaction,
        account: active,
        network: 'testnet',
      });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome) throw new Error('Ví chưa trả về digest giao dịch.');
      pending = { ...pending, digest: outcome.digest, status: 'submitted' };
      saveRecord(pending);
      setReview(undefined);
      await resolveTransaction(pending);
    } catch (caught) {
      if (pending) {
        saveRecord({ ...pending, status: isWalletRejection(caught) ? 'rejected' : 'unknown' });
        setReview(undefined);
      } else {
        setError(caught instanceof Error ? caught.message : 'Không thể yêu cầu ví ký lệnh.');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function checkDigest() {
    if (!record || checking || lock.current) return;
    setChecking(true);
    try {
      await resolveTransaction(record);
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="panel limit-order-panel" aria-labelledby="limit-order-heading">
      <div className="limit-order-panel__heading">
        <div>
          <p className="panel-kicker">Sui Testnet · DeepBookV3</p>
          <h2 id="limit-order-heading">Đặt lệnh limit</h2>
          <p className="limit-order-panel__intro">
            Giá và số lượng được kiểm tra theo tick, lot, số dư BalanceManager và phí on-chain.
          </p>
        </div>
        <p className="mono limit-order-panel__manager" title={managerId}>
          Manager: {managerId}
        </p>
      </div>

      {error && (
        <p className="wallet-error" role="alert">
          {error}
        </p>
      )}
      {!supported && (
        <p className="wallet-error" role="alert">
          Kết nối đúng ví BalanceManager trên Sui Testnet để đặt lệnh.
        </p>
      )}
      {unresolved && record && (
        <p className="limit-order-panel__warning" role="status">
          Giao dịch trước vẫn đang được theo dõi. Kiểm tra digest trước khi tạo lệnh mới.
        </p>
      )}

      <form className="limit-order-form" onSubmit={prepareReview}>
        <div className="limit-order-form__fields">
          <label>
            Chiều lệnh
            <select
              value={side}
              disabled={busy || unresolved || !recordLoaded}
              onChange={(event) => {
                setSide(event.target.value as LimitOrderSide);
                invalidateReview();
              }}
            >
              <option value="buy">Mua SUI bằng DBUSDC</option>
              <option value="sell">Bán SUI lấy DBUSDC</option>
            </select>
          </label>
          <label>
            Giá (DBUSDC / SUI)
            <input
              inputMode="decimal"
              autoComplete="off"
              value={price}
              disabled={busy || unresolved || !recordLoaded}
              onChange={(event) => {
                setPrice(event.target.value);
                invalidateReview();
              }}
              placeholder="0,00"
              aria-describedby="limit-order-price-help"
            />
          </label>
          <label>
            Số lượng (SUI)
            <input
              inputMode="decimal"
              autoComplete="off"
              value={quantity}
              disabled={busy || unresolved || !recordLoaded}
              onChange={(event) => {
                setQuantity(event.target.value);
                invalidateReview();
              }}
              placeholder="0,00"
              aria-describedby="limit-order-quantity-help"
            />
          </label>
          <label>
            Time-in-force
            <select
              value={timeInForce}
              disabled={busy || unresolved || !recordLoaded}
              onChange={(event) => {
                setTimeInForce(event.target.value as LimitOrderTimeInForce);
                invalidateReview();
              }}
            >
              {Object.entries(TIME_IN_FORCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="limit-order-form__hints">
          <p id="limit-order-price-help">Giá phải khớp tick size hiện tại của pool.</p>
          <p id="limit-order-quantity-help">
            Số lượng phải đạt minimum và khớp lot size. Tài sản đặt lệnh lấy từ BalanceManager.
          </p>
        </div>
        <button
          className="limit-order-form__submit"
          type="submit"
          disabled={!supported || busy || unresolved || !recordLoaded || !price || !quantity}
        >
          {!recordLoaded
            ? 'Đang kiểm tra lệnh gần nhất…'
            : busy
              ? 'Đang mô phỏng…'
              : 'Mô phỏng & xem lại lệnh'}
        </button>
      </form>

      {currentReview && (
        <section className="limit-order-review" aria-labelledby="limit-order-review-heading">
          <h3 id="limit-order-review-heading">Xem lại intent trước khi ký</h3>
          {!reviewFresh && (
            <p className="wallet-error" role="alert">
              Bản mô phỏng đã cũ. Mô phỏng lại lệnh để cập nhật số dư, phí và điều kiện pool.
            </p>
          )}
          <dl>
            <div>
              <dt>Hướng và cặp</dt>
              <dd>{side === 'buy' ? 'Mua SUI / DBUSDC' : 'Bán SUI / DBUSDC'}</dd>
            </div>
            <div>
              <dt>Giá limit</dt>
              <dd>
                {formatAmount(currentReview.prepared.price, MARKET.quote.decimals)} DBUSDC / SUI
              </dd>
            </div>
            <div>
              <dt>Số lượng</dt>
              <dd>{formatAmount(currentReview.prepared.quantity, MARKET.base.decimals)} SUI</dd>
            </div>
            <div>
              <dt>Time-in-force</dt>
              <dd>{TIME_IN_FORCE_LABELS[currentReview.prepared.timeInForce]}</dd>
            </div>
            <div>
              <dt>Phí maker / taker</dt>
              <dd>
                {formatFeeRate(currentReview.prepared.makerFeeRate)} /{' '}
                {formatFeeRate(currentReview.prepared.takerFeeRate)} · trả bằng DEEP Testnet
              </dd>
            </div>
            <div>
              <dt>DEEP tối thiểu</dt>
              <dd>
                {formatAmount(currentReview.prepared.minimumDeepStake, MARKET.fee.decimals)} DEEP
              </dd>
            </div>
            <div>
              <dt>Gas mô phỏng</dt>
              <dd>{formatAmount(currentReview.prepared.gasEstimate, MARKET.base.decimals)} SUI</dd>
            </div>
            <div>
              <dt>Chủ sở hữu</dt>
              <dd className="mono">{currentReview.owner}</dd>
            </div>
            <div>
              <dt>BalanceManager</dt>
              <dd className="mono">{currentReview.managerId}</dd>
            </div>
            <div>
              <dt>Client order ID</dt>
              <dd className="mono">{currentReview.prepared.clientOrderId}</dd>
            </div>
          </dl>
          <p className="limit-order-review__hint">
            Giao dịch chỉ được gửi sau khi bạn xác nhận trong ví. POST_ONLY có thể bị từ chối nếu
            giá giao cắt sổ lệnh tại thời điểm thực thi.
          </p>
          <div className="limit-order-review__actions">
            <button
              className="limit-order-review__submit"
              type="button"
              disabled={busy || unresolved || !supported || !reviewFresh}
              onClick={submitOrder}
            >
              Ký và đặt lệnh trong ví
            </button>
            <button
              className="wallet-secondary-action"
              type="button"
              disabled={busy}
              onClick={invalidateReview}
            >
              Hủy xem lại
            </button>
          </div>
        </section>
      )}

      {record && (
        <section className="limit-order-status" data-state={record.status} aria-live="polite">
          <h3>Lệnh gần nhất</h3>
          <p>{STATUS_LABELS[record.status]}</p>
          <p>
            {record.side === 'buy' ? 'Mua' : 'Bán'} {record.quantity} SUI tại {record.price} DBUSDC
            · {TIME_IN_FORCE_LABELS[record.timeInForce]}
          </p>
          {record.status !== 'rejected' && (
            <a
              className="mono limit-order-status__digest"
              href={`https://suiscan.xyz/testnet/tx/${record.digest}`}
              target="_blank"
              rel="noreferrer"
            >
              {record.digest} ↗
            </a>
          )}
          {['submitted', 'unknown'].includes(record.status) && (
            <button
              className="wallet-secondary-action"
              type="button"
              disabled={checking}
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
