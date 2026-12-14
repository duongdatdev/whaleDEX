'use client';

import type { MintPlan, QueuedOrderView, SellPlan } from '@mysten/deepbook-v3/predict';
import { cost } from '@mysten/deepbook-v3/predict';
import { useCurrentAccount, useCurrentClient, useCurrentNetwork } from '@mysten/dapp-kit-react';
import Link from 'next/link';
import { formatPredictPrice, formatReviewPrice } from './predict-price';
import { PredictAssetIcon } from './predict-asset-icon';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PredictBoard, PredictMarketDetail } from '../lib/predict-live';
import {
  createPredictClient,
  loadPredictMarketDetail,
  loadPredictBoards,
  MIN_MARKET_LIFETIME_MS,
  parsePredictAmount,
} from '../lib/predict-live';
import { dAppKit } from '../lib/dapp-kit';
import {
  readPredictIntents,
  reservePredictIntent,
  removePredictIntent,
  writePredictIntent,
  type PredictIntent,
} from '../lib/predict-transaction-history';
import type { PredictMarketRoute } from '../lib/predict-market-route';
import { OutcomesDiscovery } from './outcomes-discovery';
import { WatchPredictMarket } from './predict-watchlist';
import { WalletControlLoader } from './wallet-control-loader';
import styles from './predict-live.module.css';

const money = (value: number) =>
  value.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 6 });

function expiry(value: bigint) {
  return new Date(Number(value)).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function shortId(value: string) {
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function isNotFound(error: unknown) {
  return (
    typeof error === 'object' && error !== null && 'code' in error && error.code === 'NOT_FOUND'
  );
}

type PredictClientInstance = ReturnType<typeof createPredictClient>;
type PurchaseMode = 'quantity' | 'budget';
type Plan = {
  owner: string;
  market: PredictBoard | PredictMarketDetail;
  side: 'up' | 'down';
  strike: number;
  amount: string;
  mode: PurchaseMode;
  value: MintPlan;
};
type SavedQueueOrder = {
  marketId: string;
  underlying?: 'BTC' | 'ETH';
  expiryMs: string;
  side: 'up' | 'down';
  strike: number;
  recordId: string;
  kind?: 'mint' | 'sell';
  rootId?: string;
  positionOrderId?: string;
  quantityRaw?: string;
  lastKnownState?: string;
};
type QueueRow = {
  saved: SavedQueueOrder;
  view: QueuedOrderView | null;
  status: string;
  settled: boolean;
  settlementPrice: number | null;
  payout?: number;
};
type SellTarget = { saved: SavedQueueOrder; view: QueuedOrderView | null; quantity: number };
type SellReview = { owner: string; target: SellTarget; amount: string; value: SellPlan };
type FundingReview = {
  owner: string;
  action: 'deposit' | 'withdraw';
  amount: number;
  createAccount: boolean;
  transaction: Awaited<ReturnType<PredictClientInstance['tx']['deposit']>>;
  gasEstimate: bigint;
  gasPaymentMocked: boolean;
};
type FundingPending = {
  id: string;
  owner: string;
  digest: string;
  action: FundingReview['action'];
  status: PredictIntent['status'];
  createdAt: number;
};
type PendingOrder = PredictIntent & { order?: Omit<SavedQueueOrder, 'recordId'> };

function orderStorageKey(owner: string) {
  return `whaledex.predict.queue.v1:${owner.toLowerCase()}`;
}
function readSavedOrders(owner?: string): SavedQueueOrder[] {
  if (!owner || typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(orderStorageKey(owner)) ?? '[]');
    return Array.isArray(value)
      ? value.filter(
          (item): item is SavedQueueOrder =>
            !!item &&
            typeof item === 'object' &&
            'marketId' in item &&
            typeof item.marketId === 'string' &&
            (!('underlying' in item) || item.underlying === 'BTC' || item.underlying === 'ETH') &&
            'expiryMs' in item &&
            typeof item.expiryMs === 'string' &&
            'side' in item &&
            (item.side === 'up' || item.side === 'down') &&
            'strike' in item &&
            typeof item.strike === 'number' &&
            'recordId' in item &&
            typeof item.recordId === 'string' &&
            (!('kind' in item) || item.kind === 'mint' || item.kind === 'sell') &&
            (!('rootId' in item) || typeof item.rootId === 'string') &&
            (!('positionOrderId' in item) || typeof item.positionOrderId === 'string') &&
            (!('quantityRaw' in item) || typeof item.quantityRaw === 'string') &&
            (!('lastKnownState' in item) || typeof item.lastKnownState === 'string'),
        )
      : [];
  } catch {
    return [];
  }
}

function openPosition(view: QueuedOrderView | null) {
  const state = view?.view;
  return state && (state.state === 'filled' || state.state === 'refunded') && state.sellable
    ? state.position
    : null;
}

function writeSavedOrders(owner: string, orders: SavedQueueOrder[]) {
  window.localStorage.setItem(orderStorageKey(owner), JSON.stringify(orders));
}

function PredictMarketDetailView({
  detail,
  market,
  loading,
  error,
  onRefresh,
  refreshing,
  now,
  onTrade,
}: {
  detail: PredictMarketRoute;
  market: PredictMarketDetail | undefined;
  loading: boolean;
  error: string | undefined;
  onRefresh: () => void;
  refreshing: boolean;
  now: number;
  onTrade: (side: 'up' | 'down') => void;
}) {
  const accepting = !!market?.accepting && Number(market.expiryMs) - now >= MIN_MARKET_LIFETIME_MS;
  const hasPrice =
    market?.up !== null &&
    market?.up !== undefined &&
    market?.down !== null &&
    market?.down !== undefined;

  return (
    <section className={styles.detail} aria-labelledby="predict-detail-title">
      <Link className={styles.detailBack} href={detail.backHref}>
        {detail.backHref === '/outcomes/watchlist'
          ? 'Quay lại danh sách theo dõi'
          : 'Quay lại danh mục'}
      </Link>
      <header className={styles.detailHeader}>
        <div>
          <p className={styles.detailKicker}>PREDICT · SUI TESTNET</p>
          <h1 id="predict-detail-title">
            <PredictAssetIcon symbol={detail.underlying} size={28} /> {detail.underlying} trên{' '}
            {money(detail.strike)} USD?
          </h1>
          <p>Hợp đồng dự đoán theo mốc giá oracle tại thời điểm quyết toán.</p>
        </div>
        <div className={styles.detailActions}>
          {market && <WatchPredictMarket market={detail} />}
          <button type="button" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? 'Đang cập nhật…' : 'Làm mới giá'}
          </button>
        </div>
      </header>

      <dl className={styles.detailFacts}>
        <div>
          <dt>Tài sản</dt>
          <dd>{detail.underlying}</dd>
        </div>
        <div>
          <dt>Mốc cố định</dt>
          <dd>{money(detail.strike)} USD</dd>
        </div>
        <div>
          <dt>Quyết toán</dt>
          <dd>{expiry(detail.expiryMs)} · UTC+7</dd>
        </div>
        <div>
          <dt>Mốc tham chiếu</dt>
          <dd>
            {market?.referencePrice === null || market?.referencePrice === undefined
              ? 'Chưa có dữ liệu'
              : `${money(market.referencePrice)} USD`}
          </dd>
        </div>
      </dl>

      {loading ? (
        <p className={styles.detailStatus} role="status">
          Đang xác minh thị trường và báo giá tại mốc này…
        </p>
      ) : error ? (
        <p className={styles.detailStatus} role="status">
          {error}
        </p>
      ) : null}

      <section className={styles.detailTrade} aria-labelledby="predict-detail-prices">
        <div className={styles.detailTradeHeading}>
          <div>
            <h2 id="predict-detail-prices">Chọn kết quả</h2>
            <p>Giá mỗi hợp đồng · DUSDC</p>
          </div>
          <span className={accepting ? styles.detailOpen : styles.detailClosed}>
            {loading
              ? 'Đang kiểm tra'
              : !market
                ? 'Chưa xác minh'
                : !market.accepting
                  ? 'Đã đóng'
                  : !hasPrice
                    ? 'Chưa có báo giá'
                    : 'Đang nhận lệnh'}
          </span>
        </div>
        <div className={styles.detailChoices}>
          <button
            type="button"
            disabled={!accepting || !hasPrice || loading}
            onClick={() => onTrade('up')}
          >
            <span>Mua Có · trên mốc</span>
            <strong>{hasPrice ? formatPredictPrice(market?.up) : '—'}</strong>
          </button>
          <button
            type="button"
            disabled={!accepting || !hasPrice || loading}
            onClick={() => onTrade('down')}
          >
            <span>Mua Không · dưới hoặc bằng</span>
            <strong>{hasPrice ? formatPredictPrice(market?.down) : '—'}</strong>
          </button>
        </div>
      </section>

      <details className={styles.detailRules}>
        <summary>Quy tắc quyết toán</summary>
        <p>
          Có thắng nếu giá {detail.underlying} do oracle ghi nhận khi quyết toán cao hơn{' '}
          {money(detail.strike)} USD. Không thắng nếu giá bằng hoặc thấp hơn. Mỗi hợp đồng thắng
          nhận 1 DUSDC.
        </p>
        <p>
          Thời điểm quyết toán: {expiry(detail.expiryMs)} · UTC+7. DUSDC trên Sui Testnet không có
          giá trị thật.
        </p>
        <a
          href={`https://suiscan.xyz/testnet/object/${detail.marketId}`}
          target="_blank"
          rel="noreferrer"
        >
          Xem thị trường trên Sui Explorer
        </a>
      </details>
    </section>
  );
}

export function PredictLive({
  description,
  detail,
  view = 'discovery',
}: {
  description?: string;
  detail?: PredictMarketRoute;
  view?: 'discovery' | 'portfolio';
}) {
  const account = useCurrentAccount({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  const suiClient = useCurrentClient({ dAppKit });
  const client = useMemo(() => createPredictClient(suiClient), [suiClient]);
  const owner = account?.address;
  const connectedToTestnet =
    !!account && network === 'testnet' && account.chains.includes('sui:testnet');

  const [boards, setBoards] = useState<PredictBoard[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [ticket, setTicket] = useState<{
    board: PredictBoard | PredictMarketDetail;
    details: boolean;
  }>();
  const ticketRef = useRef<HTMLDialogElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const positionsRef = useRef<HTMLElement>(null);
  const [accountBalance, setAccountBalance] = useState<number | null>();
  const [walletBalance, setWalletBalance] = useState<number>();
  const [positions, setPositions] = useState<Array<{ marketId: string; orderId: bigint }>>([]);
  const [queueRows, setQueueRows] = useState<QueueRow[]>([]);
  const [sellReview, setSellReview] = useState<SellReview>();
  const [sellAmounts, setSellAmounts] = useState<Record<string, string>>({});
  const [positionFilter, setPositionFilter] = useState<'open' | 'settling' | 'settled'>('open');
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [spend, setSpend] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [purchaseMode, setPurchaseMode] = useState<PurchaseMode>('quantity');
  const [side, setSide] = useState<'up' | 'down'>('up');
  const [actionMode, setActionMode] = useState<'buy' | 'sell'>('buy');
  const [slippageCents, setSlippageCents] = useState(5);
  const [plan, setPlan] = useState<Plan>();
  const [fundingReview, setFundingReview] = useState<FundingReview>();
  const [fundingPending, setFundingPending] = useState<FundingPending[]>([]);
  const [pendingOrder, setPendingOrder] = useState<PendingOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [digest, setDigest] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const detailKey = detail
    ? `${detail.marketId}:${detail.underlying}:${detail.expiryMs}:${detail.strike}:${refreshTick}`
    : '';
  const [detailResult, setDetailResult] = useState<{
    key: string;
    market: PredictMarketDetail | null;
    error?: string;
  }>();
  const currentDetail = detailResult?.key === detailKey ? detailResult : undefined;
  const detailMarket = currentDetail?.market;
  const detailQuoteAvailable =
    detailMarket?.up !== null &&
    detailMarket?.up !== undefined &&
    detailMarket?.down !== null &&
    detailMarket?.down !== undefined;
  const detailAccepting =
    !!detailMarket?.accepting && Number(detailMarket.expiryMs) - now >= MIN_MARKET_LIFETIME_MS;
  const detailBoard = detailMarket && detailQuoteAvailable ? detailMarket : undefined;

  const currentBoard = ticket && boards.find((board) => board.id === ticket.board.id);
  const selected = detail ? ticket?.board : (currentBoard ?? ticket?.board);
  const selectedIsOpen = detail
    ? detailAccepting && detailQuoteAvailable
    : !!currentBoard &&
      !currentBoard.mintPaused &&
      Number(currentBoard.expiryMs) - now >= MIN_MARKET_LIFETIME_MS;
  const activePlan =
    plan &&
    plan.owner === owner &&
    plan.market.id === selected?.id &&
    plan.side === side &&
    plan.amount === spend &&
    plan.strike === selected?.strike &&
    plan.mode === purchaseMode &&
    actionMode === 'buy' &&
    selectedIsOpen
      ? plan
      : undefined;
  const parsedDeposit = parsePredictAmount(depositAmount);
  const parsedWithdraw = parsePredictAmount(withdrawAmount);
  const parsedSpend =
    purchaseMode === 'quantity' && !/^\d+(?:[.,]\d{1,2})?$/.test(spend)
      ? null
      : parsePredictAmount(spend);
  const hasAccount = accountBalance !== undefined && accountBalance !== null;
  const currentFundingPending = fundingPending.filter(
    (item) => item.owner.toLowerCase() === owner?.toLowerCase(),
  );
  const currentPendingOrder = pendingOrder.filter(
    (item) => item.owner.toLowerCase() === owner?.toLowerCase(),
  );
  const activeFundingPending = currentFundingPending.some((item) => item.status !== 'superseded');
  const activePendingOrder = currentPendingOrder.some((item) => item.status !== 'superseded');
  const positionRows = queueRows.flatMap((row) => {
    const position = openPosition(row.view);
    return position
      ? [{ ...row, position, quantity: Number(position.quantityRaw) / 1_000_000 }]
      : [];
  });
  const visibleQueueRows = queueRows.filter((row) => {
    const expired = now >= Number(row.saved.expiryMs);
    const settled = row.settled && (!row.view || row.view.view.state === 'closed');
    if (positionFilter === 'settled') return settled;
    if (positionFilter === 'settling') return !settled && (expired || row.settled);
    return !settled && !expired;
  });

  useEffect(() => {
    const restore = () => {
      setFundingPending([]);
      setPendingOrder([]);
      setDigest('');
      if (!owner) return;
      const incomplete = readPredictIntents(window.localStorage, owner).filter(
        (intent) => !['confirmed', 'failed', 'rejected'].includes(intent.status),
      );
      const funding = incomplete.filter(
        (intent) => intent.action === 'deposit' || intent.action === 'withdraw',
      );
      const orders = incomplete.filter(
        (intent) => intent.action === 'buy' || intent.action === 'sell',
      );
      setFundingPending(
        funding.map((intent) => ({
          id: intent.id,
          owner: intent.owner,
          digest: intent.digest ?? '',
          action: intent.action as FundingReview['action'],
          status: intent.status,
          createdAt: intent.createdAt,
        })),
      );
      setPendingOrder(orders as PendingOrder[]);
      setDigest(funding.at(-1)?.digest ?? orders.at(-1)?.digest ?? '');
    };
    restore();
    window.addEventListener('storage', restore);
    return () => window.removeEventListener('storage', restore);
  }, [owner]);

  useEffect(() => {
    if (!detail) return;
    let active = true;
    void loadPredictMarketDetail(client, {
      id: detail.marketId,
      underlying: detail.underlying,
      expiryMs: detail.expiryMs,
      strike: detail.strike,
    })
      .then((market) => {
        if (active)
          setDetailResult({
            key: detailKey,
            market,
            ...(market === null
              ? { error: 'Không tìm thấy thị trường khớp với liên kết này.' }
              : !market.accepting
                ? { error: 'Thị trường đã đóng, không nhận lệnh mới.' }
                : market.up === null || market.down === null
                  ? { error: 'Không có báo giá hợp lệ cho mốc giá đã chọn.' }
                  : {}),
          });
      })
      .catch(() => {
        if (active)
          setDetailResult({
            key: detailKey,
            market: null,
            error: 'Không thể xác minh thị trường trên Sui Testnet.',
          });
      });
    return () => {
      active = false;
    };
  }, [client, detail, detailKey]);

  useEffect(() => {
    const dialog = ticketRef.current;
    if (ticket && dialog && !dialog.open) dialog.showModal();
    if (detailsRef.current) detailsRef.current.open = ticket?.details ?? false;
  }, [ticket]);

  function openTicket(id: string, outcome?: 'up' | 'down', mode: 'buy' | 'sell' = 'buy') {
    const board = detail
      ? detailBoard?.id === id
        ? detailBoard
        : undefined
      : boards.find((item) => item.id === id);
    if (!board || busy) return;
    setSelectedId(id);
    setActionMode(mode);
    setSide(outcome ?? 'up');
    setPlan(undefined);
    setSellReview(undefined);
    setFundingReview(undefined);
    setActionError('');
    setNotice('');
    setDigest('');
    setSpend('');
    setTicket({ board, details: outcome === undefined && mode === 'buy' });
  }

  const refresh = useCallback(() => {
    setRefreshing(true);
    setLoadError('');
    setRefreshTick((value) => value + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const read = async (predictClient: PredictClientInstance) => {
      const nextBoards = await loadPredictBoards(predictClient, suiClient).catch(() => {
        if (active) setLoadError('Chưa làm mới được thị trường Predict trên Sui Testnet.');
        return null;
      });
      if (!active) return;
      if (nextBoards) {
        setBoards(nextBoards);
        setSelectedId((current) =>
          nextBoards.some((board) => board.id === current) ? current : (nextBoards[0]?.id ?? ''),
        );
      }
      if (owner && connectedToTestnet) {
        const [balance, wallet] = await Promise.all([
          predictClient.read.balance(owner).catch((error: unknown) => {
            if (isNotFound(error)) return null;
            throw error;
          }),
          suiClient.core.getBalance({ owner, coinType: predictClient.cfg.quoteCoinType }),
        ]);
        const nextPositions = balance === null ? [] : await predictClient.read.positions(owner);
        const recovered = readSavedOrders(owner);
        const rows = await Promise.all(
          recovered.map(async (order) => {
            const descriptor = {
              underlying: order.underlying ?? 'BTC',
              expiryMs: BigInt(order.expiryMs),
              marketId: order.marketId,
              side: order.side,
              strike: order.strike,
            } as const;
            try {
              const view = await predictClient.read.order(descriptor, BigInt(order.recordId));
              const settlement = await predictClient.read.settlement(descriptor);
              if (view) {
                const position = openPosition(view);
                const saved = position
                  ? {
                      ...order,
                      rootId: position.rootId.toString(),
                      positionOrderId: position.orderId.toString(),
                      quantityRaw: position.quantityRaw.toString(),
                      lastKnownState: view.view.state,
                    }
                  : { ...order, lastKnownState: view.view.state };
                const status = settlement.settled
                  ? view.view.state === 'closed'
                    ? 'settled'
                    : 'settling'
                  : view.view.state;
                const payout =
                  settlement.settled && settlement.settlementPriceRaw !== null && position
                    ? Number(
                        cost.settledPayout(
                          position.orderId,
                          settlement.settlementPriceRaw,
                          settlement.tickSizeRaw,
                        ),
                      ) / 1_000_000
                    : undefined;
                return {
                  saved,
                  view,
                  status,
                  settled: settlement.settled,
                  settlementPrice: settlement.settlementPrice,
                  payout,
                } satisfies QueueRow;
              }
              const payout =
                settlement.settled &&
                settlement.settlementPriceRaw !== null &&
                order.positionOrderId &&
                ['filled', 'refunded'].includes(order.lastKnownState ?? '')
                  ? Number(
                      cost.settledPayout(
                        BigInt(order.positionOrderId),
                        settlement.settlementPriceRaw,
                        settlement.tickSizeRaw,
                      ),
                    ) / 1_000_000
                  : undefined;
              return {
                saved: order,
                view: null,
                status: settlement.settled ? 'settled' : 'record unavailable',
                settled: settlement.settled,
                settlementPrice: settlement.settlementPrice,
                payout,
              } satisfies QueueRow;
            } catch {
              return {
                saved: order,
                view: null,
                status: 'read failed',
                settled: false,
                settlementPrice: null,
              } satisfies QueueRow;
            }
          }),
        );
        if (!active) return;
        const currentPositions = new Map<string, QueueRow>();
        for (const row of rows) {
          const position = openPosition(row.view);
          if (!position) continue;
          const previous = currentPositions.get(position.rootId.toString());
          const previousPosition = openPosition(previous?.view ?? null);
          if (!previousPosition || position.openedAtMs >= previousPosition.openedAtMs) {
            currentPositions.set(position.rootId.toString(), row);
          }
        }
        const currentRecordIds = new Set(
          [...currentPositions.values()].map((row) => row.saved.recordId),
        );
        const pendingSaleRoots = new Set(
          rows
            .filter(
              (row) =>
                row.saved.kind === 'sell' &&
                ['placed', 'priced', 'refunding'].includes(row.view?.view.state ?? '') &&
                row.saved.rootId,
            )
            .map((row) => row.saved.rootId!),
        );
        const persisted = rows.map((row) => {
          const position = openPosition(row.view);
          const latest = position && currentRecordIds.has(row.saved.recordId);
          const pendingSale =
            row.saved.kind === 'sell' && pendingSaleRoots.has(row.saved.rootId ?? '');
          const previousSnapshot = rows.find(
            (candidate) =>
              candidate.saved.recordId !== row.saved.recordId &&
              candidate.saved.rootId === row.saved.rootId &&
              candidate.saved.positionOrderId,
          )?.saved;
          return {
            ...row.saved,
            ...(latest && position
              ? {
                  rootId: position.rootId.toString(),
                  positionOrderId: position.orderId.toString(),
                  quantityRaw: position.quantityRaw.toString(),
                  lastKnownState: row.view?.view.state,
                }
              : pendingSale
                ? {
                    positionOrderId: row.saved.positionOrderId ?? previousSnapshot?.positionOrderId,
                    quantityRaw: row.saved.quantityRaw ?? previousSnapshot?.quantityRaw,
                  }
                : row.saved.rootId
                  ? { positionOrderId: undefined, quantityRaw: undefined }
                  : {}),
          };
        });
        writeSavedOrders(owner, persisted);
        setAccountBalance(balance);
        setWalletBalance(Number(wallet.balance.balance) / 1_000_000);
        setPositions(nextPositions);
        setQueueRows(rows.map((row, index) => ({ ...row, saved: persisted[index]! })));
      } else {
        setAccountBalance(undefined);
        setWalletBalance(undefined);
        setPositions([]);
        setQueueRows([]);
      }
    };

    void read(client)
      .catch(() => {
        if (active) setLoadError('Không đọc được thị trường Predict từ Sui Testnet.');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      active = false;
    };
  }, [client, suiClient, owner, connectedToTestnet, refreshTick]);

  useEffect(() => {
    const update = () => {
      setNow(Date.now());
      refresh();
    };
    const initialUpdate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(update, 15_000);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(timer);
    };
  }, [refresh]);

  async function prepareFunding(action: FundingReview['action']) {
    const amount = action === 'deposit' ? parsedDeposit : parsedWithdraw;
    if (!owner || !account || !connectedToTestnet || !amount || busy) return;
    if (activeFundingPending || activePendingOrder) {
      setActionError(
        'Kiểm tra digest của giao dịch trước khi bắt đầu giao dịch nạp hoặc rút khác.',
      );
      return;
    }
    if (action === 'deposit' && (walletBalance === undefined || amount > walletBalance)) {
      setActionError('Số dư ví DUSDC không đủ để nạp số tiền này.');
      return;
    }
    if (
      action === 'withdraw' &&
      (accountBalance === null || accountBalance === undefined || amount > accountBalance)
    ) {
      setActionError('Số dư DUSDC trong tài khoản Predict không đủ để rút.');
      return;
    }
    setBusy(true);
    setActionError('');
    setNotice('');
    setFundingReview(undefined);
    try {
      const transaction =
        action === 'deposit'
          ? client.tx.deposit(owner, amount, { create: accountBalance === null })
          : await client.tx.withdraw(owner, amount);
      transaction.setSender(owner);
      const simulated = await suiClient.core.simulateTransaction({
        transaction,
        include: { effects: true },
      });
      const effects = simulated.Transaction?.effects;
      if (simulated.FailedTransaction || !effects?.status.success) {
        throw new Error(
          simulated.FailedTransaction?.status.error?.message ??
            effects?.status.error?.message ??
            'Mô phỏng giao dịch thất bại.',
        );
      }
      const gas = effects.gasUsed;
      const estimatedGas =
        BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate);
      const gasEstimate = estimatedGas > 0n ? estimatedGas : 0n;
      const sui = await suiClient.core.getBalance({ owner, coinType: '0x2::sui::SUI' });
      const suiAvailable = BigInt(sui.balance.balance);
      if (suiAvailable < gasEstimate) {
        throw new Error(`Số dư SUI thấp hơn phí mô phỏng ${money(Number(gasEstimate) / 1e9)} SUI.`);
      }
      setFundingReview({
        owner,
        action,
        amount,
        createAccount: action === 'deposit' && accountBalance === null,
        transaction,
        gasEstimate,
        gasPaymentMocked: simulated.gasPaymentMocked,
      });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Không thể mô phỏng giao dịch DUSDC.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function signFunding() {
    if (!fundingReview || !owner || !account || busy) return;
    const current = dAppKit.stores.$connection.get().account;
    if (
      !current ||
      current.address.toLowerCase() !== fundingReview.owner.toLowerCase() ||
      owner.toLowerCase() !== fundingReview.owner.toLowerCase() ||
      !current.chains.includes('sui:testnet') ||
      dAppKit.stores.$currentNetwork.get() !== 'testnet' ||
      network !== 'testnet' ||
      !account.chains.includes('sui:testnet') ||
      !connectedToTestnet
    ) {
      setFundingReview(undefined);
      setActionError('Ví hoặc mạng đã đổi. Kết nối lại Sui Testnet rồi mô phỏng giao dịch mới.');
      return;
    }
    setBusy(true);
    setActionError('');
    setNotice('');
    setDigest('');
    const intent: PredictIntent = {
      id: `${Date.now()}-${Math.random()}`,
      owner: fundingReview.owner,
      action: fundingReview.action,
      status: 'awaiting-signature',
      createdAt: Date.now(),
      amount: fundingReview.amount,
    };
    let submitted = false;
    let failedOnChain = false;
    let signAttempted = false;
    let historyPersistenceFailed = false;
    try {
      const reserved = reservePredictIntent(window.localStorage, intent);
      if (reserved !== true) {
        throw new Error(
          reserved === null
            ? 'Trình duyệt không cho lưu trạng thái giao dịch. Hãy bật local storage rồi thử lại trước khi ký.'
            : 'Đang có intent Predict chưa rõ kết quả. Kiểm tra giao dịch trước khi ký tiếp.',
        );
      }
      const currentFunding = {
        id: intent.id,
        owner: intent.owner,
        digest: '',
        action: intent.action as FundingReview['action'],
        status: intent.status,
        createdAt: intent.createdAt,
      };
      setFundingPending((items) => [
        ...items.filter((item) => item.id !== intent.id),
        currentFunding,
      ]);
      signAttempted = true;
      const result = await dAppKit.signAndExecuteTransaction({
        transaction: fundingReview.transaction,
        account: current,
        network: 'testnet',
      });
      if (result.FailedTransaction) {
        failedOnChain = true;
        throw new Error(
          result.FailedTransaction.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
      }
      if (!result.Transaction)
        throw new Error('Ví không trả về digest; trạng thái giao dịch chưa xác định.');
      const submittedDigest = result.Transaction.digest;
      submitted = true;
      setDigest(submittedDigest);
      setFundingPending((items) => [
        ...items.filter((item) => item.id !== intent.id),
        {
          id: intent.id,
          owner: fundingReview.owner,
          digest: submittedDigest,
          action: fundingReview.action,
          status: 'submitted',
          createdAt: intent.createdAt,
        },
      ]);
      intent.digest = submittedDigest;
      intent.status = 'submitted';
      if (!writePredictIntent(window.localStorage, intent)) {
        historyPersistenceFailed = true;
        setActionError(
          'Giao dịch đã gửi, nhưng trình duyệt không lưu được lịch sử. Hãy giữ digest để tra cứu.',
        );
      }
      setFundingReview(undefined);
      await suiClient.core.waitForTransaction({ digest: submittedDigest, timeout: 20_000 });
      const confirmed = await suiClient.core.getTransaction({
        digest: submittedDigest,
        include: { effects: true },
      });
      if (confirmed.FailedTransaction) {
        failedOnChain = true;
        throw new Error(
          confirmed.FailedTransaction.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
      }
      if (!confirmed.Transaction?.effects)
        throw new Error('Chưa có effects để xác nhận giao dịch.');
      if (!confirmed.Transaction.effects.status.success) {
        failedOnChain = true;
        throw new Error(
          confirmed.Transaction.effects.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
      }
      setFundingPending((items) => items.filter((item) => item.id !== intent.id));
      intent.status = 'confirmed';
      writePredictIntent(window.localStorage, intent);
      removePredictIntent(window.localStorage, intent.owner, intent.id);
      setNotice(
        fundingReview.action === 'deposit'
          ? 'Sui đã xác nhận giao dịch nạp DUSDC.'
          : 'Sui đã xác nhận giao dịch rút DUSDC về ví.',
      );
      if (fundingReview.action === 'deposit') setDepositAmount('');
      else setWithdrawAmount('');
      refresh();
    } catch (error) {
      const rejected =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error.code === 4001 || error.code === 4001000);
      const uncertain = submitted || (signAttempted && !rejected && !failedOnChain);
      if (rejected) {
        removePredictIntent(window.localStorage, intent.owner, intent.id);
        setFundingPending((items) => items.filter((item) => item.id !== intent.id));
      } else if (failedOnChain) {
        intent.status = 'failed';
        writePredictIntent(window.localStorage, intent);
        removePredictIntent(window.localStorage, intent.owner, intent.id);
        setFundingPending((items) => items.filter((item) => item.id !== intent.id));
      } else if (uncertain) {
        intent.status = submitted ? 'unknown' : 'unknown';
        writePredictIntent(window.localStorage, intent);
        setFundingPending((items) => [
          ...items.filter((item) => item.id !== intent.id),
          {
            id: intent.id,
            owner: intent.owner,
            digest: intent.digest ?? '',
            action: intent.action as FundingReview['action'],
            status: 'unknown',
            createdAt: intent.createdAt,
          },
        ]);
      }
      setActionError(
        `${
          uncertain
            ? 'Chưa xác định được kết quả giao dịch. Không gửi lại trước khi kiểm tra digest trên chain.'
            : error instanceof Error
              ? error.message
              : 'Không thể gửi giao dịch DUSDC.'
        }${historyPersistenceFailed ? ' Trình duyệt không lưu được history; hãy giữ digest để tra cứu.' : ''}`,
      );
      if (rejected) setNotice('Bạn đã hủy yêu cầu ký giao dịch.');
      else if (failedOnChain) setNotice('Giao dịch thất bại on-chain.');
      else if (fundingReview.action === 'deposit') setNotice('Trạng thái nạp chưa được xác nhận.');
      else setNotice('Trạng thái rút chưa được xác nhận.');
    } finally {
      setBusy(false);
    }
  }

  async function checkFundingStatus(pending: FundingPending) {
    if (!pending.digest || busy || pending.owner.toLowerCase() !== owner?.toLowerCase()) return;
    setBusy(true);
    setActionError('');
    try {
      const result = await suiClient.core.getTransaction({
        digest: pending.digest,
        include: { effects: true },
      });
      if (result.FailedTransaction) {
        const failedIntent = readPredictIntents(window.localStorage, pending.owner).find(
          (item) => item.id === pending.id,
        );
        if (failedIntent) {
          failedIntent.status = 'failed';
          writePredictIntent(window.localStorage, failedIntent);
          removePredictIntent(window.localStorage, pending.owner, pending.id);
        }
        setFundingPending((items) => items.filter((item) => item.id !== pending.id));
        setActionError(
          result.FailedTransaction.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
        return;
      }
      if (!result.Transaction?.effects)
        throw new Error('Chưa tìm thấy effects xác nhận trên chain.');
      if (!result.Transaction.effects.status.success) {
        const failedIntent = readPredictIntents(window.localStorage, pending.owner).find(
          (item) => item.id === pending.id,
        );
        if (failedIntent) {
          failedIntent.status = 'failed';
          writePredictIntent(window.localStorage, failedIntent);
          removePredictIntent(window.localStorage, pending.owner, pending.id);
        }
        setFundingPending((items) => items.filter((item) => item.id !== pending.id));
        setActionError(
          result.Transaction.effects.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
        return;
      }
      const completed = pending;
      const intent = readPredictIntents(window.localStorage, completed.owner).find(
        (item) => item.id === completed.id,
      );
      if (intent) {
        intent.status = 'confirmed';
        writePredictIntent(window.localStorage, intent);
        removePredictIntent(window.localStorage, completed.owner, intent.id);
      }
      setFundingPending((items) => items.filter((item) => item.id !== pending.id));
      setActionError('');
      setNotice(
        completed.action === 'deposit'
          ? 'Sui đã xác nhận giao dịch nạp DUSDC.'
          : 'Sui đã xác nhận giao dịch rút DUSDC về ví.',
      );
      refresh();
    } catch {
      setActionError(
        'Digest chưa có xác nhận trên chain. Hãy chờ rồi kiểm tra lại; không gửi giao dịch mới.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkOrderStatus(pending: PendingOrder) {
    if (!pending.digest || busy || pending.owner.toLowerCase() !== owner?.toLowerCase()) return;
    setBusy(true);
    setActionError('');
    try {
      const receipt = await suiClient.core.getTransaction({
        digest: pending.digest,
        include: { events: true, effects: true },
      });
      const transaction = receipt.Transaction;
      if (!transaction) throw new Error('Chưa đọc được receipt từ Sui. Hãy thử kiểm tra lại sau.');
      if (transaction.effects && !transaction.effects.status.success) {
        const failed = { ...pending, status: 'failed' as const };
        writePredictIntent(window.localStorage, failed);
        removePredictIntent(window.localStorage, failed.owner, failed.id);
        setPendingOrder((items) => items.filter((item) => item.id !== pending.id));
        throw new Error(
          transaction.effects.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
      }
      if (!pending.order) throw new Error('Thiếu thông tin lệnh để khôi phục từ receipt.');
      const { recordId } = client.decode.enqueue(transaction);
      const saved: SavedQueueOrder = { ...pending.order, recordId: recordId.toString() };
      const orders = readSavedOrders(pending.owner).filter(
        (item) => item.recordId !== saved.recordId,
      );
      writeSavedOrders(pending.owner, [...orders, saved]);
      const confirmed = { ...pending, status: 'confirmed' as const };
      writePredictIntent(window.localStorage, confirmed);
      removePredictIntent(window.localStorage, confirmed.owner, confirmed.id);
      setPendingOrder((items) => items.filter((item) => item.id !== pending.id));
      setNotice('Đã khôi phục mã lệnh từ receipt Sui. Trạng thái khớp được đọc riêng từ on-chain.');
      refresh();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Chưa đọc được trạng thái giao dịch.',
      );
    } finally {
      setBusy(false);
    }
  }

  function continueAfterWarning(intent: PredictIntent) {
    const continued = { ...intent, status: 'superseded' as const };
    if (!writePredictIntent(window.localStorage, continued)) {
      setActionError(
        'Không thể lưu lựa chọn tiếp tục trong trình duyệt. Giao dịch mới chưa được mở.',
      );
      return;
    }
    if (intent.action === 'deposit' || intent.action === 'withdraw') {
      setFundingPending((items) =>
        items.map((item) => (item.id === intent.id ? { ...item, status: 'superseded' } : item)),
      );
    } else {
      setPendingOrder((items) =>
        items.map((item) => (item.id === intent.id ? { ...item, status: 'superseded' } : item)),
      );
    }
    setActionError('');
  }

  async function deposit() {
    if (!owner || !account || !connectedToTestnet || !parsedDeposit || busy) return;
    await prepareFunding('deposit');
  }

  async function withdraw() {
    if (!owner || !account || !connectedToTestnet || !parsedWithdraw || !hasAccount || busy) return;
    await prepareFunding('withdraw');
  }

  async function reviewOrder() {
    if (
      !owner ||
      !connectedToTestnet ||
      !selected ||
      !selectedIsOpen ||
      !parsedSpend ||
      !hasAccount ||
      busy
    )
      return;
    setBusy(true);
    setActionError('');
    setNotice('');
    setPlan(undefined);
    setDigest('');
    try {
      let marketForOrder: PredictBoard | PredictMarketDetail = selected;
      if (detail) {
        const fresh = await loadPredictMarketDetail(client, {
          id: detail.marketId,
          underlying: detail.underlying,
          expiryMs: detail.expiryMs,
          strike: detail.strike,
        }).catch(() => null);
        if (!fresh || !fresh.accepting || fresh.up === null || fresh.down === null) {
          setDetailResult({
            key: detailKey,
            market: fresh,
            error: !fresh
              ? 'Không xác minh được mốc giá này trên thị trường.'
              : !fresh.accepting
                ? 'Thị trường đã đóng, không nhận lệnh mới.'
                : 'Báo giá tại mốc giá đã chọn không còn khả dụng. Hãy tải lại.',
          });
          throw new Error('Không có báo giá hợp lệ tại mốc giá đã chọn. Lệnh chưa được gửi.');
        }
        marketForOrder = fresh;
        setDetailResult({ key: detailKey, market: fresh });
      }
      const strike = detail?.strike ?? marketForOrder.strike;
      const market = {
        underlying: detail?.underlying ?? marketForOrder.underlying ?? 'BTC',
        expiryMs: detail?.expiryMs ?? marketForOrder.expiryMs,
        marketId: detail?.marketId ?? marketForOrder.id,
        side,
        strike,
      };
      const value = await client.read.planMint(owner, market, {
        ...(purchaseMode === 'quantity' ? { quantity: parsedSpend } : { amount: parsedSpend }),
        slippageCents,
      });
      setPlan({
        owner,
        market: marketForOrder,
        side,
        strike,
        amount: spend,
        mode: purchaseMode,
        value,
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không tạo được bản xem lại lệnh.');
    } finally {
      setBusy(false);
    }
  }

  async function submitOrder() {
    if (
      !owner ||
      !account ||
      !connectedToTestnet ||
      !activePlan ||
      busy ||
      activeFundingPending ||
      activePendingOrder
    )
      return;
    if (Number(activePlan.market.expiryMs) - Date.now() < MIN_MARKET_LIFETIME_MS) {
      setPlan(undefined);
      setActionError('Thị trường sắp hết hạn. Chọn kỳ hạn khác để đặt lệnh.');
      return;
    }
    if (!activePlan.value.accepting) {
      setActionError('Lệnh hiện không qua được kiểm tra của thị trường. Hãy tải lại báo giá.');
      return;
    }
    setBusy(true);
    setActionError('');
    setNotice('');
    let intent: PendingOrder | undefined;
    let failedOnChain = false;
    let historyPersistenceFailed = false;
    try {
      const descriptor = {
        underlying: activePlan.market.underlying ?? 'BTC',
        expiryMs: activePlan.market.expiryMs,
        marketId: activePlan.market.id,
        side: activePlan.side,
        strike: activePlan.strike,
      };
      const queued = await client.tx.enqueuePlan(owner, descriptor, activePlan.value);
      if (
        dAppKit.stores.$connection.get().account?.address !== owner ||
        dAppKit.stores.$currentNetwork.get() !== 'testnet'
      )
        throw new Error('Ví hoặc mạng đã đổi. Hãy xem lại lệnh trên Sui Testnet.');
      intent = {
        id: `${Date.now()}-${Math.random()}`,
        owner,
        action: 'buy',
        status: 'awaiting-signature',
        createdAt: Date.now(),
        order: {
          marketId: descriptor.marketId,
          underlying: descriptor.underlying,
          expiryMs: descriptor.expiryMs.toString(),
          side: descriptor.side,
          strike: descriptor.strike,
          kind: 'mint',
        },
      };
      const reserved = reservePredictIntent(window.localStorage, intent);
      if (reserved !== true) {
        intent = undefined;
        throw new Error(
          reserved === null
            ? 'Trình duyệt không cho lưu trạng thái giao dịch. Hãy bật local storage rồi thử lại trước khi ký.'
            : 'Đang có intent Predict chưa rõ kết quả. Kiểm tra giao dịch trước khi ký tiếp.',
        );
      }
      setPendingOrder((items) => [...items.filter((item) => item.id !== intent!.id), intent!]);
      const result = await dAppKit.signAndExecuteTransaction({
        transaction: queued.transaction,
        account,
        network: 'testnet',
      });
      if (result.FailedTransaction) {
        failedOnChain = true;
        throw new Error(result.FailedTransaction.status.error?.message ?? 'Giao dịch bị từ chối.');
      }
      setDigest(result.Transaction.digest);
      setPendingOrder((items) =>
        items.map((item) =>
          item.id === intent!.id
            ? { ...item, digest: result.Transaction.digest, status: 'submitted' }
            : item,
        ),
      );
      intent.digest = result.Transaction.digest;
      intent.status = 'submitted';
      if (!writePredictIntent(window.localStorage, intent)) {
        historyPersistenceFailed = true;
        setActionError(
          'Giao dịch đã gửi, nhưng trình duyệt không lưu được history. Hãy giữ digest để tra cứu.',
        );
      }
      setPlan(undefined);
      setNotice('Đã gửi giao dịch lên Sui. Đang đọc mã lệnh từ biên nhận.');
      const receipt = await suiClient.core.getTransaction({
        digest: result.Transaction.digest,
        include: { events: true },
      });
      if (!receipt.Transaction)
        throw new Error(
          'Không đọc được receipt để khôi phục mã lệnh; hãy tải lại trang và kiểm tra giao dịch trên explorer.',
        );
      const { recordId } = client.decode.enqueue(receipt.Transaction);
      const saved: SavedQueueOrder = {
        marketId: activePlan.market.id,
        underlying: activePlan.market.underlying ?? 'BTC',
        expiryMs: activePlan.market.expiryMs.toString(),
        side: activePlan.side,
        strike: activePlan.strike,
        recordId: recordId.toString(),
        kind: 'mint',
      };
      const allOrders = [
        ...readSavedOrders(owner).filter((order) => order.recordId !== saved.recordId),
        saved,
      ];
      writeSavedOrders(owner, allOrders);
      intent.status = 'confirmed';
      writePredictIntent(window.localStorage, intent);
      removePredictIntent(window.localStorage, owner, intent.id);
      setPendingOrder((items) => items.filter((item) => item.id !== intent!.id));
      setNotice(
        'Lệnh đã được Sui xác nhận và xếp hàng. Bộ xử lý sẽ khớp theo giá Pyth tại thời điểm lệnh hoặc hoàn tiền; trạng thái khớp chưa được giả định.',
      );
      refresh();
    } catch (error) {
      if (intent) {
        const rejected =
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          (error.code === 4001 || error.code === 4001000);
        if (rejected) {
          removePredictIntent(window.localStorage, intent.owner, intent.id);
          setPendingOrder((items) => items.filter((item) => item.id !== intent!.id));
        } else if (failedOnChain) {
          intent.status = 'failed';
          writePredictIntent(window.localStorage, intent);
          removePredictIntent(window.localStorage, intent.owner, intent.id);
          setPendingOrder((items) => items.filter((item) => item.id !== intent!.id));
        } else {
          intent.status = 'unknown';
          writePredictIntent(window.localStorage, intent);
          setPendingOrder((items) => [...items.filter((item) => item.id !== intent!.id), intent!]);
        }
      }
      setActionError(
        `${error instanceof Error ? error.message : 'Không gửi được lệnh lên Sui.'}${historyPersistenceFailed ? ' Trình duyệt không lưu được history; hãy giữ digest để tra cứu.' : ''}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function reviewSell(target: SellTarget, amountValue: string) {
    const amount = parsePredictAmount(amountValue);
    if (
      !owner ||
      !connectedToTestnet ||
      !amount ||
      busy ||
      activeFundingPending ||
      activePendingOrder
    )
      return;
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      if (
        !boards.some((item) => item.id === target.saved.marketId) &&
        now < Number(target.saved.expiryMs)
      ) {
        throw new Error('Không tìm thấy thị trường của vị thế này.');
      }
      const descriptor = {
        underlying: target.saved.underlying ?? 'BTC',
        expiryMs: BigInt(target.saved.expiryMs),
        marketId: target.saved.marketId,
        side: target.saved.side,
        strike: target.saved.strike,
      } as const;
      const value = await client.read.planSell(owner, descriptor, {
        recordId: BigInt(target.saved.recordId),
        quantity: amount,
        slippageCents,
      });
      setSellReview({ owner, target, amount: amountValue, value });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Không tạo được bản xem lại lệnh bán.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitSell() {
    if (
      !sellReview ||
      !owner ||
      !account ||
      !connectedToTestnet ||
      busy ||
      activeFundingPending ||
      activePendingOrder
    )
      return;
    const current = dAppKit.stores.$connection.get().account;
    if (
      !current ||
      current.address.toLowerCase() !== sellReview.owner.toLowerCase() ||
      owner.toLowerCase() !== sellReview.owner.toLowerCase() ||
      !current.chains.includes('sui:testnet') ||
      dAppKit.stores.$currentNetwork.get() !== 'testnet' ||
      network !== 'testnet' ||
      !connectedToTestnet
    ) {
      setSellReview(undefined);
      setActionError('Ví hoặc mạng đã đổi. Kết nối lại Sui Testnet rồi xem lại lệnh bán.');
      return;
    }
    setBusy(true);
    setActionError('');
    setNotice('');
    let intent: PendingOrder | undefined;
    let failedOnChain = false;
    let historyPersistenceFailed = false;
    try {
      const { saved, view } = sellReview.target;
      const descriptor = {
        underlying: saved.underlying ?? 'BTC',
        expiryMs: BigInt(saved.expiryMs),
        marketId: saved.marketId,
        side: saved.side,
        strike: saved.strike,
      } as const;
      const latest = await client.read.order(descriptor, BigInt(saved.recordId));
      const position = openPosition(latest);
      if (
        !latest ||
        !position ||
        position.rootId !== BigInt(saved.rootId ?? '-1') ||
        position.rootId !== (openPosition(view)?.rootId ?? -1n)
      ) {
        setSellReview(undefined);
        refresh();
        throw new Error('Vị thế đã đổi trạng thái. Tải lại dữ liệu trước khi bán.');
      }
      const currentPlan = await client.read.planSell(owner, descriptor, {
        recordId: BigInt(saved.recordId),
        quantity: parsePredictAmount(sellReview.amount)!,
        slippageCents: sellReview.value.slippage.cents,
      });
      const old = sellReview.value.raw;
      const fresh = currentPlan.raw;
      if (
        old.minProceeds !== fresh.minProceeds ||
        old.minProbability !== fresh.minProbability ||
        old.orderFee !== fresh.orderFee
      ) {
        setSellReview({
          ...sellReview,
          target: { ...sellReview.target, view: latest },
          value: currentPlan,
        });
        setNotice('Báo giá bán đã thay đổi. Kiểm tra lại số tiền nhận ròng rồi xác nhận lại.');
        return;
      }
      if (!currentPlan.accepting)
        throw new Error('Thị trường chưa nhận lệnh bán. Tải lại báo giá.');
      const queued = await client.tx.enqueuePlan(owner, descriptor, currentPlan);
      intent = {
        id: `${Date.now()}-${Math.random()}`,
        owner,
        action: 'sell',
        status: 'awaiting-signature',
        createdAt: Date.now(),
        order: {
          marketId: saved.marketId,
          underlying: saved.underlying ?? 'BTC',
          expiryMs: saved.expiryMs,
          side: saved.side,
          strike: saved.strike,
          kind: 'sell',
          rootId: position.rootId.toString(),
          positionOrderId: position.orderId.toString(),
          quantityRaw: position.quantityRaw.toString(),
        },
      };
      const reserved = reservePredictIntent(window.localStorage, intent);
      if (reserved !== true) {
        intent = undefined;
        throw new Error(
          reserved === null
            ? 'Trình duyệt không cho lưu trạng thái giao dịch. Hãy bật local storage rồi thử lại trước khi ký.'
            : 'Đang có intent Predict chưa rõ kết quả. Kiểm tra giao dịch trước khi ký tiếp.',
        );
      }
      setPendingOrder((items) => [...items.filter((item) => item.id !== intent!.id), intent!]);
      const result = await dAppKit.signAndExecuteTransaction({
        transaction: queued.transaction,
        account: current,
        network: 'testnet',
      });
      if (result.FailedTransaction) {
        failedOnChain = true;
        throw new Error(
          result.FailedTransaction.status.error?.message ?? 'Giao dịch bán thất bại on-chain.',
        );
      }
      if (!result.Transaction)
        throw new Error('Ví chưa trả digest; trạng thái lệnh bán chưa xác định.');
      setDigest(result.Transaction.digest);
      setPendingOrder((items) =>
        items.map((item) =>
          item.id === intent!.id
            ? { ...item, digest: result.Transaction.digest, status: 'submitted' }
            : item,
        ),
      );
      intent.digest = result.Transaction.digest;
      intent.status = 'submitted';
      if (!writePredictIntent(window.localStorage, intent)) {
        historyPersistenceFailed = true;
        setActionError(
          'Giao dịch đã gửi, nhưng trình duyệt không lưu được history. Hãy giữ digest để tra cứu.',
        );
      }
      const receipt = await suiClient.core.getTransaction({
        digest: result.Transaction.digest,
        include: { events: true },
      });
      if (!receipt.Transaction) {
        setNotice('Lệnh bán đã gửi; receipt chưa sẵn sàng. Trạng thái khớp chưa được xác nhận.');
        return;
      }
      const { recordId } = client.decode.enqueue(receipt.Transaction);
      const savedOrder: SavedQueueOrder = {
        marketId: saved.marketId,
        underlying: saved.underlying ?? 'BTC',
        expiryMs: saved.expiryMs,
        side: saved.side,
        strike: saved.strike,
        recordId: recordId.toString(),
        kind: 'sell',
        rootId: position.rootId.toString(),
        positionOrderId: position.orderId.toString(),
        quantityRaw: position.quantityRaw.toString(),
      };
      const allOrders = [...readSavedOrders(owner), savedOrder];
      writeSavedOrders(owner, allOrders);
      intent.status = 'confirmed';
      writePredictIntent(window.localStorage, intent);
      removePredictIntent(window.localStorage, owner, intent.id);
      setPendingOrder((items) => items.filter((item) => item.id !== intent!.id));
      setSellReview(undefined);
      setSellAmounts((current) => ({ ...current, [savedOrder.recordId]: '' }));
      setNotice(
        'Lệnh bán đã được xếp hàng. Chưa được tính là khớp; trạng thái sẽ cập nhật từ on-chain.',
      );
      refresh();
    } catch (error) {
      if (intent) {
        const rejected =
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          (error.code === 4001 || error.code === 4001000);
        if (rejected) {
          removePredictIntent(window.localStorage, intent.owner, intent.id);
          setPendingOrder((items) => items.filter((item) => item.id !== intent!.id));
        } else if (failedOnChain) {
          intent.status = 'failed';
          writePredictIntent(window.localStorage, intent);
          removePredictIntent(window.localStorage, intent.owner, intent.id);
          setPendingOrder((items) => items.filter((item) => item.id !== intent!.id));
        } else {
          intent.status = 'unknown';
          writePredictIntent(window.localStorage, intent);
          setPendingOrder((items) => [...items.filter((item) => item.id !== intent!.id), intent!]);
        }
      }
      setActionError(
        `${error instanceof Error ? error.message : 'Không gửi được lệnh bán lên Sui.'}${historyPersistenceFailed ? ' Trình duyệt không lưu được history; hãy giữ digest để tra cứu.' : ''}`,
      );
    } finally {
      setBusy(false);
    }
  }

  const feedback = (
    <>
      {notice && (
        <p className={styles.success} role="status">
          {notice}{' '}
          {digest && (
            <a href={`https://suiscan.xyz/testnet/tx/${digest}`} target="_blank" rel="noreferrer">
              Xem giao dịch {shortId(digest)}
            </a>
          )}
        </p>
      )}
      {actionError && (
        <p className={styles.alert} role="alert">
          {actionError}
        </p>
      )}
      {currentPendingOrder.map((pending) => (
        <section className={styles.review} aria-label="Kiểm tra giao dịch Predict" key={pending.id}>
          <h4>
            {pending.status === 'superseded'
              ? 'Giao dịch Predict cũ cần đối chiếu'
              : 'Giao dịch Predict chưa rõ trạng thái'}
          </h4>
          <p>
            {pending.status === 'superseded'
              ? 'Bạn đã chọn tiếp tục dù giao dịch cũ chưa rõ kết quả. Có thể phát sinh lệnh trùng; vẫn giữ digest để đối chiếu.'
              : 'Giữ lại intent và digest. Không ký lại trước khi kiểm tra receipt on-chain.'}
          </p>
          {pending.digest ? (
            <>
              <a
                href={`https://suiscan.xyz/testnet/tx/${pending.digest}`}
                target="_blank"
                rel="noreferrer"
              >
                Mở digest {shortId(pending.digest)}
              </a>
              <button type="button" disabled={busy} onClick={() => void checkOrderStatus(pending)}>
                {busy ? 'Đang kiểm tra…' : 'Kiểm tra và khôi phục receipt'}
              </button>
            </>
          ) : (
            <p>Ví chưa trả digest. Kiểm tra lịch sử ví; digest sẽ được giữ nếu ví cung cấp lại.</p>
          )}
          {pending.status !== 'superseded' && (
            <button type="button" disabled={busy} onClick={() => continueAfterWarning(pending)}>
              Tiếp tục dù có nguy cơ gửi trùng
            </button>
          )}
        </section>
      ))}
    </>
  );

  return (
    <div
      className={`${styles.page}${!detail && view === 'discovery' ? ` ${styles.overview}` : ''}`}
      aria-description={description}
    >
      {loadError && (
        <div className={styles.alert} role="alert">
          <span>{loadError}</span>
          {(detail || view !== 'discovery') && (
            <button type="button" onClick={refresh}>
              Tải lại thị trường
            </button>
          )}
        </div>
      )}
      {(currentFundingPending.length > 0 || currentPendingOrder.length > 0) && (
        <div className={styles.alert} role="alert" aria-label="Giao dịch Predict cần đối chiếu">
          Có giao dịch Predict chưa rõ kết quả. Digest và intent được giữ theo ví; mở phiếu hoặc tài
          khoản DUSDC để kiểm tra receipt. Nếu chọn tiếp tục, giao dịch mới có nguy cơ bị gửi trùng.
        </div>
      )}

      {loading ? (
        <p role="status">Đang đọc thị trường, giá và trạng thái on-chain…</p>
      ) : (
        <div className={styles.layout}>
          {detail ? (
            <PredictMarketDetailView
              detail={detail}
              market={detailMarket ?? undefined}
              loading={!currentDetail}
              error={currentDetail?.error}
              onRefresh={refresh}
              refreshing={refreshing}
              now={now}
              onTrade={(outcome) => openTicket(detail.marketId, outcome)}
            />
          ) : view === 'portfolio' ? (
            <section className={styles.portfolioHeader} aria-labelledby="predict-portfolio-title">
              <Link href="/outcomes?view=crypto">Quay lại thị trường Crypto</Link>
              <div>
                <p className={styles.portfolioKicker}>PREDICT · SUI TESTNET</p>
                <h1 id="predict-portfolio-title">Kết quả của tôi</h1>
                <p>Theo dõi lệnh, vị thế và trạng thái quyết toán của ví.</p>
              </div>
            </section>
          ) : (
            <OutcomesDiscovery
              boards={boards}
              selectedId={selectedId || undefined}
              onFeature={setSelectedId}
              unavailable={!!loadError || refreshing}
              onTrade={openTicket}
              onRefresh={refresh}
              refreshing={refreshing}
            />
          )}

          {selected && (
            <dialog
              ref={ticketRef}
              className={`${styles.ticketDialog} ${styles.tradePanel}`}
              aria-labelledby="predict-ticket-heading"
              onClose={() => setTicket(undefined)}
              onCancel={(event) => {
                if (busy) event.preventDefault();
              }}
            >
              <div className={styles.ticketHeading}>
                <div>
                  <h3 id="predict-ticket-heading">Phiếu dự đoán</h3>
                  <p className={styles.contract}>
                    <PredictAssetIcon symbol={selected.underlying ?? 'BTC'} size={26} />
                    {selected.underlying ?? 'BTC'} trên {money(selected.strike)} USD?
                  </p>
                  <p>Quyết toán {expiry(selected.expiryMs)} · UTC+7</p>
                  <small className={selectedIsOpen ? styles.live : styles.count}>
                    {selectedIsOpen ? 'Đang nhận lệnh qua hàng đợi' : 'Đã ngừng nhận lệnh'}
                  </small>
                </div>
                <button
                  className={styles.ticketClose}
                  type="button"
                  disabled={busy}
                  onClick={() => ticketRef.current?.close()}
                >
                  Đóng
                </button>
              </div>

              <details ref={detailsRef} className={styles.ticketRules}>
                <summary>Chi tiết thị trường và quy tắc quyết toán</summary>
                <p>
                  Có thắng nếu giá {selected.underlying ?? 'BTC'} do oracle ghi nhận khi quyết toán
                  cao hơn ${money(selected.strike)}. Không thắng nếu giá bằng hoặc thấp hơn. Mỗi hợp
                  đồng thắng nhận 1 DUSDC.
                </p>
                <p>Quyết toán {expiry(selected.expiryMs)} · UTC+7</p>
                <a
                  href={`https://suiscan.xyz/testnet/object/${selected.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Xem thị trường trên Sui Explorer
                </a>
              </details>

              <div className={styles.tradeActions} role="group" aria-label="Hành động giao dịch">
                <button
                  type="button"
                  aria-pressed={actionMode === 'buy'}
                  onClick={() => setActionMode('buy')}
                >
                  Mua
                </button>
                <button
                  type="button"
                  aria-pressed={actionMode === 'sell'}
                  onClick={() => setActionMode('sell')}
                >
                  Bán
                </button>
              </div>
              {actionMode === 'buy' && (
                <div
                  className={`${styles.sideButtons} ${styles.outcomeChoices}`}
                  role="group"
                  aria-label="Chọn kết quả"
                >
                  {(['up', 'down'] as const).map((outcome) => (
                    <button
                      key={outcome}
                      type="button"
                      aria-pressed={side === outcome}
                      aria-label={`${outcome === 'up' ? 'Có' : 'Không'} ${formatPredictPrice(selected[outcome])}`}
                      onClick={() => setSide(outcome)}
                    >
                      <span>{outcome === 'up' ? 'Có' : 'Không'}</span>
                      <strong>{formatPredictPrice(selected[outcome])}</strong>
                    </button>
                  ))}
                </div>
              )}
              {actionMode === 'buy' && (
                <small className={styles.note}>Giá tham chiếu mỗi hợp đồng, chưa gồm phí.</small>
              )}

              {connectedToTestnet && hasAccount && (
                <label className={styles.ticketSlippage}>
                  Trượt giá tối đa
                  <select
                    value={slippageCents}
                    disabled={busy}
                    onChange={(event) => {
                      setSlippageCents(Number(event.target.value));
                      setPlan(undefined);
                      setSellReview(undefined);
                    }}
                  >
                    {[1, 3, 5, 10].map((cents) => (
                      <option key={cents} value={cents}>
                        {formatPredictPrice(cents / 100)}/hợp đồng
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className={styles.accountBox}>
                <div className={styles.balanceInfo}>
                  <strong>Tài khoản Predict</strong>
                  <span>
                    {!connectedToTestnet
                      ? 'Kết nối ví Sui Testnet để xem số dư và giao dịch.'
                      : accountBalance === undefined
                        ? 'Đang đọc tài khoản…'
                        : accountBalance === null
                          ? 'Chưa tạo tài khoản. Nạp DUSDC sẽ tạo tài khoản và nạp trong một giao dịch.'
                          : `${money(accountBalance)} DUSDC khả dụng · ${positions.length} vị thế mở`}
                  </span>
                </div>
                {!account && (
                  <div className={styles.connect}>
                    <WalletControlLoader />
                  </div>
                )}
                {connectedToTestnet && hasAccount && (
                  <small>
                    Ví: {walletBalance === undefined ? '—' : `${money(walletBalance)} DUSDC`}
                  </small>
                )}
              </div>

              {connectedToTestnet && (
                <>
                  <details className={styles.ticketRules} open={!hasAccount}>
                    <summary>Nạp hoặc rút DUSDC</summary>
                    <form
                      className={styles.depositForm}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void deposit();
                      }}
                    >
                      <label htmlFor="predict-deposit">
                        {hasAccount ? 'Nạp DUSDC vào Predict' : 'Nạp DUSDC và tạo tài khoản'}
                      </label>
                      <div className={styles.inputRow}>
                        <input
                          id="predict-deposit"
                          inputMode="decimal"
                          autoComplete="off"
                          value={depositAmount}
                          onChange={(event) => {
                            setFundingReview(undefined);
                            setDepositAmount(event.target.value);
                          }}
                          placeholder="0.00"
                        />
                        <span>DUSDC</span>
                        <button
                          disabled={
                            !parsedDeposit ||
                            busy ||
                            walletBalance === undefined ||
                            activeFundingPending ||
                            activePendingOrder
                          }
                        >
                          {busy
                            ? 'Đang mô phỏng…'
                            : hasAccount
                              ? 'Xem lại nạp DUSDC'
                              : 'Xem lại tạo tài khoản và nạp'}
                        </button>
                      </div>
                      <small>
                        Ví đang có{' '}
                        {walletBalance === undefined ? '—' : `${money(walletBalance)} DUSDC`}
                      </small>
                    </form>

                    {hasAccount && accountBalance !== null && (
                      <form
                        className={styles.depositForm}
                        onSubmit={(event) => {
                          event.preventDefault();
                          void withdraw();
                        }}
                      >
                        <label htmlFor="predict-withdraw">Rút DUSDC về ví</label>
                        <div className={styles.inputRow}>
                          <input
                            id="predict-withdraw"
                            inputMode="decimal"
                            autoComplete="off"
                            value={withdrawAmount}
                            onChange={(event) => {
                              setFundingReview(undefined);
                              setWithdrawAmount(event.target.value);
                            }}
                            placeholder="0.00"
                          />
                          <span>DUSDC</span>
                          <button
                            disabled={
                              !parsedWithdraw || busy || activeFundingPending || activePendingOrder
                            }
                          >
                            {busy ? 'Đang mô phỏng…' : 'Xem lại rút DUSDC'}
                          </button>
                        </div>
                      </form>
                    )}
                  </details>

                  {hasAccount && actionMode === 'buy' && (
                    <form
                      className={styles.orderForm}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void reviewOrder();
                      }}
                    >
                      <div
                        className={styles.sideButtons}
                        role="group"
                        aria-label="Cách nhập lệnh mua"
                      >
                        {(['quantity', 'budget'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={purchaseMode === mode}
                            onClick={() => {
                              if (purchaseMode !== mode) {
                                setSpend('');
                                setPurchaseMode(mode);
                              }
                            }}
                          >
                            {mode === 'quantity' ? 'Số hợp đồng' : 'Ngân sách'}
                          </button>
                        ))}
                      </div>
                      <label htmlFor="predict-spend">
                        {purchaseMode === 'quantity' ? 'Số lượng hợp đồng' : 'Ngân sách tối đa'}
                      </label>
                      <div className={styles.inputRow}>
                        <input
                          id="predict-spend"
                          inputMode="decimal"
                          autoComplete="off"
                          value={spend}
                          onChange={(event) => setSpend(event.target.value)}
                          placeholder="0.00"
                        />
                        <span>{purchaseMode === 'quantity' ? 'Hợp đồng' : 'DUSDC'}</span>
                      </div>
                      {purchaseMode === 'quantity' && parsedSpend !== null && (
                        <p className={styles.ticketPayout}>
                          <span>Khoản trả nếu {side === 'up' ? 'Có' : 'Không'} thắng</span>
                          <strong>{money(parsedSpend)} DUSDC</strong>
                        </p>
                      )}
                      <button
                        className={styles.primary}
                        disabled={!parsedSpend || !selectedIsOpen || busy}
                      >
                        {busy ? 'Đang tính…' : 'Xem lại lệnh'}
                      </button>
                    </form>
                  )}

                  {hasAccount && actionMode === 'sell' && (
                    <section className={styles.orderForm} aria-label="Bán vị thế mở">
                      <h4>Vị thế Có/Không đang mở</h4>
                      {positionRows.filter((row) => row.saved.marketId === selected.id).length ===
                      0 ? (
                        <p className={styles.note}>
                          Chưa có vị thế mở ở thị trường này. Lệnh đang chờ xử lý chưa thể bán.
                        </p>
                      ) : (
                        positionRows
                          .filter((row) => row.saved.marketId === selected.id)
                          .map((row) => (
                            <div className={styles.sellPosition} key={row.saved.recordId}>
                              <div>
                                <strong>
                                  {row.saved.side === 'up' ? 'Có' : 'Không'} · {money(row.quantity)}{' '}
                                  hợp đồng
                                </strong>
                                <small>
                                  Vị thế {row.position.orderId.toString()} · gốc{' '}
                                  {row.position.rootId.toString()}
                                </small>
                              </div>
                              <label htmlFor={`predict-sell-${row.saved.recordId}`}>
                                Số lượng bán
                              </label>
                              <div className={styles.inputRow}>
                                <input
                                  id={`predict-sell-${row.saved.recordId}`}
                                  aria-label={`Số lượng bán ${row.position.orderId.toString()}`}
                                  inputMode="decimal"
                                  autoComplete="off"
                                  max={row.quantity}
                                  value={sellAmounts[row.saved.recordId] ?? ''}
                                  onChange={(event) =>
                                    setSellAmounts((current) => ({
                                      ...current,
                                      [row.saved.recordId]: event.target.value,
                                    }))
                                  }
                                  placeholder={String(row.quantity)}
                                />
                                <span>DUSDC mệnh giá</span>
                                <button
                                  type="button"
                                  disabled={
                                    busy ||
                                    activeFundingPending ||
                                    activePendingOrder ||
                                    now >= Number(row.saved.expiryMs)
                                  }
                                  onClick={() =>
                                    void reviewSell(
                                      row,
                                      sellAmounts[row.saved.recordId] ?? String(row.quantity),
                                    )
                                  }
                                >
                                  Xem lại bán
                                </button>
                              </div>
                            </div>
                          ))
                      )}
                    </section>
                  )}
                </>
              )}

              {fundingReview &&
                fundingReview.owner.toLowerCase() === owner?.toLowerCase() &&
                connectedToTestnet && (
                  <section className={styles.review} aria-label="Xem lại giao dịch DUSDC">
                    <h4>
                      Xem lại {fundingReview.action === 'deposit' ? 'nạp DUSDC' : 'rút DUSDC'}
                    </h4>
                    <dl>
                      <div>
                        <dt>Số tiền</dt>
                        <dd>{money(fundingReview.amount)} DUSDC</dd>
                      </div>
                      <div>
                        <dt>Hướng</dt>
                        <dd>
                          {fundingReview.action === 'deposit'
                            ? 'Ví → tài khoản Predict'
                            : 'Tài khoản Predict → ví'}
                        </dd>
                      </div>
                      {fundingReview.createAccount && (
                        <div>
                          <dt>Tài khoản</dt>
                          <dd>Tạo mới trong giao dịch</dd>
                        </div>
                      )}
                      <div>
                        <dt>Phí SUI mô phỏng</dt>
                        <dd>≈ {money(Number(fundingReview.gasEstimate) / 1e9)} SUI</dd>
                      </div>
                    </dl>
                    {fundingReview.gasPaymentMocked && (
                      <p>Full node dùng gas mô phỏng; số phí thực tế có thể thay đổi khi gửi.</p>
                    )}
                    <p>
                      Kiểm tra số tiền và mạng Sui Testnet. Chỉ tiếp tục nếu bạn muốn mở ví để ký.
                    </p>
                    <button
                      className={styles.primary}
                      type="button"
                      disabled={busy}
                      onClick={() => void signFunding()}
                    >
                      {busy ? 'Đang xử lý…' : 'Tiếp tục tới ví ký'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setFundingReview(undefined)}
                    >
                      Hủy
                    </button>
                  </section>
                )}

              {currentFundingPending.map((pending) => (
                <section
                  className={styles.review}
                  aria-label="Kiểm tra giao dịch DUSDC"
                  key={pending.id}
                >
                  <h4>
                    {pending.status === 'superseded'
                      ? 'Giao dịch DUSDC cũ cần đối chiếu'
                      : 'Giao dịch đang chờ xác nhận'}
                  </h4>
                  <p>
                    {pending.status === 'superseded'
                      ? 'Bạn đã chọn tiếp tục dù giao dịch cũ chưa rõ kết quả. Có thể phát sinh giao dịch trùng; vẫn giữ digest để đối chiếu.'
                      : 'Chưa khẳng định giao dịch thành công. Hãy kiểm tra digest trên chain trước khi gửi giao dịch khác.'}
                  </p>
                  <p>
                    {pending.digest ? (
                      <a
                        href={`https://suiscan.xyz/testnet/tx/${pending.digest}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Mở digest {shortId(pending.digest)}
                      </a>
                    ) : (
                      <span>Ví chưa trả digest. Intent được giữ; hãy kiểm tra lịch sử ví.</span>
                    )}
                  </p>
                  {pending.digest && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void checkFundingStatus(pending)}
                    >
                      {busy ? 'Đang kiểm tra…' : 'Kiểm tra trạng thái on-chain'}
                    </button>
                  )}
                  {pending.status !== 'superseded' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => continueAfterWarning(pending)}
                    >
                      Tiếp tục dù có nguy cơ gửi trùng
                    </button>
                  )}
                </section>
              ))}

              {sellReview &&
                sellReview.owner.toLowerCase() === owner?.toLowerCase() &&
                connectedToTestnet && (
                  <section className={styles.review} aria-label="Xem lại lệnh bán">
                    <h4>Xem lại bán {sellReview.target.saved.side === 'up' ? 'Có' : 'Không'}</h4>
                    <dl>
                      <div>
                        <dt>Số lượng đóng</dt>
                        <dd>{money(sellReview.value.quote.quantityClosed)} hợp đồng</dd>
                      </div>
                      <div>
                        <dt>Giá bán hiện tại</dt>
                        <dd>{formatPredictPrice(sellReview.value.quote.probability)}</dd>
                      </div>
                      <div>
                        <dt>Tiền về nếu khớp</dt>
                        <dd>{money(sellReview.value.net)} DUSDC sau phí lệnh</dd>
                      </div>
                      <div>
                        <dt>Tiền về tối thiểu</dt>
                        <dd>{money(sellReview.value.minNet)} DUSDC</dd>
                      </div>
                      <div>
                        <dt>Phí xếp lệnh</dt>
                        <dd>{money(sellReview.value.orderFee)} DUSDC</dd>
                      </div>
                      <div>
                        <dt>Giới hạn trượt</dt>
                        <dd>
                          {formatPredictPrice(sellReview.value.slippage.cents / 100)}/hợp đồng
                        </dd>
                      </div>
                    </dl>
                    <p>
                      Lệnh bán được xếp hàng và có thể khớp hoặc hoàn vị thế. Báo giá chưa phải tiền
                      đã nhận.
                    </p>
                    {!sellReview.value.accepting && (
                      <p role="status">
                        Thị trường chưa nhận lệnh:{' '}
                        {sellReview.value.refusal ?? 'kiểm tra on-chain không đạt'}.
                      </p>
                    )}
                    <button
                      className={styles.primary}
                      type="button"
                      disabled={
                        !sellReview.value.accepting ||
                        busy ||
                        activeFundingPending ||
                        activePendingOrder
                      }
                      onClick={() => void submitSell()}
                    >
                      {busy ? 'Đang chờ ví…' : 'Xác nhận và ký lệnh bán'}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setSellReview(undefined)}>
                      Hủy xem lại
                    </button>
                  </section>
                )}

              {activePlan && (
                <section className={styles.review} aria-label="Xem lại lệnh">
                  <h4>Xem lại lệnh {activePlan.side === 'up' ? 'Có' : 'Không'}</h4>
                  <dl>
                    <div>
                      <dt>Mốc quyết toán</dt>
                      <dd>${money(activePlan.strike)}</dd>
                    </div>
                    <div>
                      <dt>Ngân sách khóa tối đa</dt>
                      <dd>{money(activePlan.value.totalDebit)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Chi phí ước tính</dt>
                      <dd>{money(activePlan.value.expectedDebit)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Giá báo mỗi hợp đồng</dt>
                      <dd>{formatReviewPrice(activePlan.value.pricePerContract)}</dd>
                    </div>
                    <div>
                      <dt>Ngân sách lệnh tối đa (trước phí xếp lệnh)</dt>
                      <dd>{money(activePlan.value.budget)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Khoản trả nếu thắng</dt>
                      <dd>{money(activePlan.value.potentialPayout)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Mức trả tối thiểu nếu thắng</dt>
                      <dd>{money(activePlan.value.minPayout)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Phí xếp lệnh</dt>
                      <dd>{money(activePlan.value.orderFee)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Độ trượt giá</dt>
                      <dd>{formatPredictPrice(activePlan.value.slippage.cents / 100)}/hợp đồng</dd>
                    </div>
                  </dl>
                  <p>
                    Lệnh được đưa vào hàng chờ, định giá theo Pyth sau khi gửi. Lệnh có thể được
                    khớp hoặc hoàn tiền; đây chưa phải xác nhận khớp.
                  </p>
                  {!activePlan.value.accepting && (
                    <p role="status">
                      Thị trường chưa nhận lệnh:{' '}
                      {activePlan.value.refusal ?? 'kiểm tra on-chain không đạt'}.
                    </p>
                  )}
                  <button
                    className={styles.primary}
                    type="button"
                    disabled={
                      !activePlan.value.accepting ||
                      busy ||
                      activeFundingPending ||
                      activePendingOrder
                    }
                    onClick={() => void submitOrder()}
                  >
                    {busy ? 'Đang chờ ví…' : 'Xác nhận và ký lệnh'}
                  </button>
                </section>
              )}

              {feedback}
            </dialog>
          )}

          {connectedToTestnet && (
            <section
              ref={positionsRef}
              tabIndex={-1}
              className={styles.positionsPanel}
              aria-labelledby="predict-positions-heading"
            >
              <div className={styles.panelHeading}>
                <div>
                  <h2 id="predict-positions-heading">Vị thế và lệnh của ví</h2>
                  <p>Chỉ tính lệnh đã khớp vào số vị thế đang mở.</p>
                </div>
                <span className={styles.count}>{positionRows.length} vị thế mở</span>
              </div>
              <div className={styles.filterTabs} role="group" aria-label="Lọc trạng thái vị thế">
                {(['open', 'settling', 'settled'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    aria-pressed={positionFilter === filter}
                    onClick={() => setPositionFilter(filter)}
                  >
                    {filter === 'open'
                      ? 'Đang mở'
                      : filter === 'settling'
                        ? 'Chờ quyết toán'
                        : 'Đã quyết toán'}
                  </button>
                ))}
              </div>
              {visibleQueueRows.length === 0 ? (
                <div className={styles.queueEmpty}>
                  <div role="status">
                    <strong>
                      {positionFilter === 'open'
                        ? 'Chưa có lệnh hoặc vị thế đang mở'
                        : positionFilter === 'settling'
                          ? 'Chưa có vị thế chờ quyết toán'
                          : 'Chưa có kết quả quyết toán'}
                    </strong>
                    <p>
                      {positionFilter === 'open'
                        ? 'Lệnh Có hoặc Không sẽ xuất hiện ở đây sau khi được xếp hàng.'
                        : positionFilter === 'settling'
                          ? 'Vị thế đã hết hạn sẽ xuất hiện ở đây trong lúc chờ kết quả.'
                          : 'Giá quyết toán và khoản trả đã xác minh sẽ xuất hiện ở đây.'}
                    </p>
                  </div>
                  {positionFilter === 'open' && (
                    <a href={detail || view === 'portfolio' ? '/outcomes' : '#predict-markets'}>
                      Xem thị trường
                    </a>
                  )}
                </div>
              ) : (
                <div className={styles.queueList}>
                  {visibleQueueRows.map((row) => {
                    const position = openPosition(row.view);
                    const settled = row.settled && (!row.view || row.view.view.state === 'closed');
                    const expired = now >= Number(row.saved.expiryMs);
                    return (
                      <article className={styles.queueRow} key={row.saved.recordId}>
                        <div className={styles.queueMarket}>
                          <strong>
                            {row.saved.underlying ?? 'BTC'} ·{' '}
                            {row.saved.side === 'up' ? 'Có' : 'Không'}
                          </strong>
                          <small>
                            {expiry(BigInt(row.saved.expiryMs))} · {shortId(row.saved.marketId)}
                          </small>
                        </div>
                        <div className={styles.queueDetail}>
                          <strong>
                            {row.saved.kind === 'sell' ? 'Bán' : 'Mua'} · #{row.saved.recordId}
                          </strong>
                          <small>
                            {position
                              ? `${money(Number(position.quantityRaw) / 1_000_000)} hợp đồng · gốc ${position.rootId}`
                              : row.status}
                          </small>
                        </div>
                        <div className={styles.queueStatus}>
                          <strong>
                            {settled
                              ? 'Đã quyết toán'
                              : expired || row.settled
                                ? 'Chờ quyết toán'
                                : row.status}
                          </strong>
                          {settled && row.settlementPrice !== null && (
                            <small>
                              {row.saved.underlying ?? 'BTC'} $ {money(row.settlementPrice)}
                            </small>
                          )}
                          {settled && row.payout !== undefined && (
                            <small>Đã trả {money(row.payout)} DUSDC</small>
                          )}
                          {settled && row.payout === undefined && (
                            <small>Không có snapshot orderId để xác minh payout.</small>
                          )}
                        </div>
                        {position &&
                          !expired &&
                          boards.some((board) => board.id === row.saved.marketId) && (
                            <button
                              type="button"
                              onClick={() => openTicket(row.saved.marketId, row.saved.side, 'sell')}
                            >
                              Bán vị thế
                            </button>
                          )}
                      </article>
                    );
                  })}
                </div>
              )}
              <p className={styles.note}>
                Predict tự thanh toán sau khi thị trường hết hạn. Giá quyết toán và khoản trả được
                xác minh từ dữ liệu trên chuỗi.
              </p>
            </section>
          )}
          {!connectedToTestnet && (
            <section ref={positionsRef} tabIndex={-1} className={styles.positionsPanel}>
              <h3>Vị thế của tôi</h3>
              <p>Kết nối ví Sui Testnet để xem lệnh và vị thế.</p>
              {!account && <WalletControlLoader />}
            </section>
          )}
        </div>
      )}

      {!ticket && feedback}
      <p className={styles.disclosure}>
        Predict là thị trường quyền chọn nhị phân có thời hạn, không phải giao dịch spot. Kết quả
        phụ thuộc giá oracle và điều kiện quyết toán của hợp đồng. DUSDC/SUI trên Testnet không có
        giá trị thật.
      </p>
    </div>
  );
}
