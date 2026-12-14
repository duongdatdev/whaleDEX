'use client';

import {
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatUnits } from '../lib/amounts';
import {
  assertFresh,
  estimatePriceImpact,
  GAS_BUDGET,
  MARKETS,
  allowlistedCoins,
  getMarket,
  prepareSwap,
  QUOTE_TTL,
  quoteSwap,
  readMarket,
  type MarketSnapshot,
  type Side,
  type SwapQuote,
  type MarketId,
} from '../lib/deepbook';

import { TX_STATUS, useTradingTransaction } from './use-trading-transaction';
import { LimitOrders } from './limit-orders';
import { MarketDepthChart } from './market-depth-chart';
import { SpotMarketHeader } from './spot-market-header';
import { SpotMarketPanels } from './spot-market-panels';
import { SpotOrderBook } from './spot-order-book';
import { SwapBalanceSummary } from './swap-balance-summary';
import { subscribeSpot } from '../lib/spot-live';
import type { SpotTrade } from '../lib/spot-market-data';
import activityStyles from './trade-activity.module.css';

export type TradeDeskView = 'all' | 'terminal' | 'trade' | 'markets' | 'orders' | 'funding';

function formatBasisPoints(value: bigint) {
  const absolute = value < 0n ? -value : value;
  const sign = value > 0n ? '+' : value < 0n ? '−' : '';
  return `${sign}${absolute / 100n},${(absolute % 100n).toString().padStart(2, '0')}%`;
}

function transactionHistoryStatus(status: string) {
  return (
    {
      'awaiting-signature': 'Chờ ký',
      submitted: 'Đã gửi',
      confirmed: 'Đã xác nhận',
      failed: 'Thất bại',
      rejected: 'Từ chối ký',
      unknown: 'Chưa rõ',
      superseded: 'Đã tiếp tục có cảnh báo',
    }[status] ?? status
  );
}

function shorten(value: string) {
  return value.length > 18 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value;
}

function transactionStatusClass(status: string) {
  if (['confirmed'].includes(status)) return activityStyles.confirmed;
  if (['failed', 'rejected'].includes(status)) return activityStyles.failed;
  if (['unknown', 'superseded'].includes(status)) return activityStyles.uncertain;
  return activityStyles.pending;
}

export function TradeDesk({
  onConfirmed,
  view = 'all',
  balanceVersion = 0,
  marketId = 'SUI_DBUSDC',
  onMarketChange,
  swapWallet,
}: {
  onConfirmed: () => void;
  view?: TradeDeskView;
  balanceVersion?: number;
  marketId?: MarketId;
  onMarketChange?: (marketId: MarketId) => void;
  swapWallet?: ReactNode;
}) {
  const account = useCurrentAccount();
  const client = useCurrentClient();
  const network = useCurrentNetwork();
  const kit = useDAppKit();
  const marketDefinition = MARKETS[marketId];
  const [market, setMarket] = useState<MarketSnapshot>();
  const [marketError, setMarketError] = useState(false);
  const [marketVersion, setMarketVersion] = useState(0);
  const [liveVersion, setLiveVersion] = useState(0);
  const [live, setLive] = useState(false);
  const [liveFills, setLiveFills] = useState<SpotTrade[]>([]);
  const [side, setSide] = useState<Side>('buy');
  const [amount, setAmount] = useState('');
  const [bps, setBps] = useState(50);
  const [impactConfirmed, setImpactConfirmed] = useState(false);
  const [review, setReview] = useState<{
    quote: SwapQuote;
    prepared: Awaited<ReturnType<typeof prepareSwap>>;
    priceImpact: ReturnType<typeof estimatePriceImpact>;
  }>();
  const [message, setMessage] = useState('');
  const [preparing, setBusy] = useState(false);
  const lock = useRef(false);
  const request = useRef(0);
  const swapReview = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const refreshBook = useRef<() => void>(() => {});
  const tracker = useTradingTransaction(() => {
    request.current++;
    setReview(undefined);
    onConfirmed();
    setMarketVersion((value) => value + 1);
  });
  const { record, records, checking, unresolved, storageAvailable } = tracker;
  const receiptMarket = getMarket(record?.spotOrder?.market ?? 'SUI_DBUSDC');
  const busy = preparing || tracker.busy;
  const activityItems =
    view === 'funding' ? [...records].sort((a, b) => b.updatedAt - a.updatedAt) : [];
  if (
    view === 'funding' &&
    record &&
    !activityItems.some((item) => item.digest === record.digest && item.owner === record.owner)
  )
    activityItems.unshift(record);

  function continueAnyway(tx: NonNullable<typeof record>) {
    if (
      window.confirm(
        'Giao dịch cũ vẫn có thể hoàn tất trên Sui. Chỉ tiếp tục nếu bạn chấp nhận nguy cơ gửi trùng. Bản ghi và digest cũ sẽ được giữ trong lịch sử.',
      )
    ) {
      tracker.continueAnyway(tx);
    }
  }

  function renderFillReceipt() {
    if (!record?.spotOrder) return null;
    if (!tracker.fillReceipt)
      return <p>Chưa xác minh được lần khớp từ giao dịch này. Xem lệnh mở hoặc Explorer.</p>;
    return (
      <dl className="ticket-summary">
        <div>
          <dt>Khớp trong giao dịch này</dt>
          <dd>
            {tracker.fillReceipt.base} {receiptMarket.base.symbol}
          </dd>
        </div>
        <div>
          <dt>Giá trung bình</dt>
          <dd>
            {tracker.fillReceipt.average} {receiptMarket.quote.symbol}/{receiptMarket.base.symbol}
          </dd>
        </div>
        <div>
          <dt>Số lần khớp</dt>
          <dd>{tracker.fillReceipt.fillCount}</dd>
        </div>
        <div>
          <dt>Phí khớp</dt>
          <dd>
            {tracker.fillReceipt.fee === undefined
              ? 'Chưa xác minh'
              : `${tracker.fillReceipt.fee} DEEP`}
          </dd>
        </div>
      </dl>
    );
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let previousAccount = kit.stores.$connection.get().account;
    let previousNetwork = kit.stores.$currentNetwork.get();
    const stopConnection = kit.stores.$connection.subscribe(({ account: nextAccount }) => {
      if (nextAccount === previousAccount) return;
      const changedWallet = previousAccount && previousAccount.address !== nextAccount?.address;
      previousAccount = nextAccount;
      // A return to the same address must not revive an old or in-flight quote.
      request.current++;
      setReview(undefined);
      if (changedWallet) setMessage('Tài khoản ví đã đổi. Lấy báo giá mới trước khi tiếp tục.');
    });
    const stopNetwork = kit.stores.$currentNetwork.subscribe((nextNetwork) => {
      if (nextNetwork === previousNetwork) return;
      previousNetwork = nextNetwork;
      request.current++;
      setReview(undefined);
      setMessage('Mạng đã đổi. Kiểm tra đang dùng Sui Testnet rồi lấy báo giá mới.');
    });
    return () => {
      stopConnection();
      stopNetwork();
    };
  }, [kit]);
  useEffect(() => {
    if (view !== 'terminal' || client.network !== 'testnet') return;
    let active = true;
    let reconnect: ReturnType<typeof setTimeout>;
    let controller: AbortController;
    let attempts = 0;
    function connect() {
      controller = new AbortController();
      void subscribeSpot(
        client,
        controller.signal,
        () => {
          if (!active) return;
          setLive(true);
          attempts = 0;
          setLiveVersion((version) => version + 1);
        },
        (fills) => {
          if (!active) return;
          if (fills.length) {
            setLiveFills((previous) =>
              [...new Map([...previous, ...fills].map((fill) => [fill.id, fill])).values()].slice(
                -250,
              ),
            );
          }
          refreshBook.current();
        },
        marketId,
      )
        .catch(() => {})
        .finally(() => {
          controller.abort();
          if (!active) return;
          setLive(false);
          reconnect = setTimeout(connect, Math.min(30_000, 2000 * 2 ** Math.min(attempts++, 4)));
        });
    }
    connect();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(reconnect);
    };
  }, [client, marketId, view]);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let refreshing = false;
    let queued = false;
    if (view === 'funding') return;
    async function refresh() {
      if (!active) return;
      if (refreshing) {
        queued = true;
        return;
      }
      clearTimeout(timer);
      refreshing = true;
      try {
        const data = await readMarket(client, marketDefinition);
        if (!active) return;
        setMarket(data);
        setMarketError(false);
      } catch {
        if (active) setMarketError(true);
      } finally {
        refreshing = false;
        if (active && view === 'terminal') {
          timer = setTimeout(refresh, queued ? 0 : live ? 15000 : 5000);
          queued = false;
        }
      }
    }
    refreshBook.current = () => void refresh();
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [client, live, marketDefinition, marketVersion, view]);

  const supported =
    network === 'testnet' &&
    client.network === 'testnet' &&
    account?.chains.includes('sui:testnet');
  const currentReview =
    review &&
    supported &&
    review.quote.owner === account?.address &&
    review.quote.marketId === marketId
      ? review
      : undefined;
  const reviewExpiresAt = currentReview
    ? Math.min(
        currentReview.quote.expiresAt,
        currentReview.priceImpact?.sourceUpdatedAt
          ? currentReview.priceImpact.sourceUpdatedAt + QUOTE_TTL
          : currentReview.quote.expiresAt,
      )
    : 0;
  const fresh = now < reviewExpiresAt;
  const impactRequiresConfirmation =
    !!currentReview && !!currentReview.priceImpact && currentReview.priceImpact.basisPoints > 100n;
  const inputCoin = side === 'sell' ? marketDefinition.base : marketDefinition.quote;
  const outputCoin = side === 'sell' ? marketDefinition.quote : marketDefinition.base;
  useEffect(() => {
    if (view === 'trade' && currentReview) swapReview.current?.focus();
  }, [currentReview, view]);

  function invalidate() {
    request.current++;
    setReview(undefined);
    setMessage('');
  }
  async function preview() {
    if (
      !account ||
      !supported ||
      kit.stores.$currentNetwork.get() !== 'testnet' ||
      lock.current ||
      unresolved ||
      tracker.busy
    )
      return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    setReview(undefined);
    setImpactConfirmed(false);
    const id = ++request.current;
    const owner = account.address;
    try {
      const [quote, referenceMarket] = await Promise.all([
        quoteSwap(client, owner, side, amount, bps, marketId),
        readMarket(client, marketDefinition),
      ]);
      if (request.current !== id) return;
      const priceImpact = estimatePriceImpact(quote, referenceMarket, marketDefinition);
      const prepared = await prepareSwap(client, quote);
      if (
        request.current === id &&
        kit.stores.$connection.get().account?.address === owner &&
        kit.stores.$currentNetwork.get() === 'testnet' &&
        client.network === 'testnet'
      )
        setReview({ quote, prepared, priceImpact });
    } catch (error) {
      if (request.current === id)
        setMessage(
          error instanceof Error && !/https?:/.test(error.message)
            ? error.message
            : 'Không thể chuẩn bị giao dịch. Kiểm tra kết nối và thử lại.',
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function submit() {
    if (
      !currentReview ||
      !supported ||
      lock.current ||
      unresolved ||
      tracker.busy ||
      (impactRequiresConfirmation && !impactConfirmed)
    )
      return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      const active = kit.stores.$connection.get().account;
      if (
        !active?.chains.includes('sui:testnet') ||
        kit.stores.$currentNetwork.get() !== 'testnet' ||
        client.network !== 'testnet'
      )
        throw new Error('Tài khoản hoặc mạng đã đổi. Kiểm tra Sui Testnet rồi lấy quote mới.');
      assertFresh(
        { ...currentReview.quote, expiresAt: reviewExpiresAt },
        active.address,
        Date.now(),
        marketId,
      );
      await tracker.execute({
        ...currentReview.prepared,
        owner: currentReview.quote.owner,
        expiresAt: reviewExpiresAt,
        action: 'Đổi token',
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể yêu cầu ký.');
    } finally {
      setReview(undefined);
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      {view === 'terminal' && (
        <div className="terminal-header">
          <SpotMarketHeader
            marketId={marketId}
            market={market}
            marketError={marketError}
            live={live}
            now={now}
            onRefresh={() => setMarketVersion((value) => value + 1)}
            onMarketChange={
              onMarketChange
                ? (next) => {
                    onMarketChange(next);
                    setMarket(undefined);
                    setMarketError(false);
                    setLiveFills([]);
                    setMarketVersion((value) => value + 1);
                  }
                : undefined
            }
          />
        </div>
      )}
      {(view === 'all' || view === 'trade') && (
        <section id="swap" className="panel" aria-labelledby="swap-heading">
          <h2 id="swap-heading">Đổi token</h2>
          <p className="swap-description">
            Đổi qua DeepBook. Dùng DEEP trả phí giao dịch và SUI trả gas.
          </p>
          {view === 'trade' && onMarketChange && (
            <label className="trade-pair-picker">
              Cặp giao dịch
              <select
                value={marketId}
                disabled={busy}
                onChange={(event) => {
                  setAmount('');
                  invalidate();
                  onMarketChange(event.target.value as MarketId);
                }}
              >
                {Object.values(MARKETS).map((pair) => (
                  <option key={pair.key} value={pair.key}>
                    {pair.base.symbol} / {pair.quote.symbol}
                  </option>
                ))}
              </select>
            </label>
          )}
          <form
            className="trade-form"
            onSubmit={(event) => {
              event.preventDefault();
              void preview();
            }}
          >
            {view !== 'trade' && (
              <label>
                Chiều giao dịch
                <select
                  value={side}
                  disabled={busy}
                  onChange={(event) => {
                    setSide(event.target.value as Side);
                    invalidate();
                  }}
                >
                  <option value="buy">
                    {marketDefinition.quote.symbol} → {marketDefinition.base.symbol}
                  </option>
                  <option value="sell">
                    {marketDefinition.base.symbol} → {marketDefinition.quote.symbol}
                  </option>
                </select>
              </label>
            )}
            <label>
              Số lượng {inputCoin.symbol}
              <input
                inputMode="decimal"
                value={amount}
                disabled={busy}
                onChange={(event) => {
                  setAmount(event.target.value);
                  invalidate();
                }}
                placeholder="0.00"
              />
            </label>
            {view === 'trade' && (
              <div className="swap-output">
                <button
                  type="button"
                  aria-label="Đảo chiều giao dịch"
                  title="Đảo chiều giao dịch"
                  disabled={busy}
                  onClick={() => {
                    setSide(side === 'buy' ? 'sell' : 'buy');
                    setAmount('');
                    invalidate();
                  }}
                >
                  ⇅
                </button>
                <span>Nhận ước tính · {outputCoin.symbol}</span>
                <output>
                  {currentReview && fresh
                    ? formatUnits(currentReview.quote.output, outputCoin.decimals)
                    : '—'}
                </output>
              </div>
            )}
            <label>
              Trượt giá tối đa
              <select
                value={bps}
                disabled={busy}
                onChange={(event) => {
                  setBps(Number(event.target.value));
                  invalidate();
                }}
              >
                <option value={10}>0,1%</option>
                <option value={50}>0,5%</option>
                <option value={100}>1%</option>
              </select>
            </label>
            <SwapBalanceSummary
              key={`${client.network}:${marketId}:${supported ? account?.address : 'disconnected'}`}
              client={client}
              owner={supported ? account?.address : undefined}
              marketId={marketId}
              side={side}
              amount={amount}
              refreshVersion={balanceVersion}
              review={currentReview ? { quote: currentReview.quote } : undefined}
            />
            <button type="submit" disabled={!supported || busy || !!unresolved || !amount}>
              {busy
                ? 'Đang xử lý…'
                : view === 'trade'
                  ? 'Xem lại giao dịch'
                  : 'Lấy quote & mô phỏng'}
            </button>
          </form>
          {!supported && (
            <p>
              {view === 'trade' && !account ? (
                <a href="#wallet">Kết nối ví để tiếp tục</a>
              ) : (
                'Kết nối ví hỗ trợ Sui Testnet để tiếp tục.'
              )}
            </p>
          )}
          {message && <p role="alert">{message}</p>}
          {currentReview && (
            <div
              className="review"
              ref={swapReview}
              role="region"
              tabIndex={-1}
              aria-label="Xem lại giao dịch"
            >
              <h3>Xem lại trước khi ký</h3>
              <p className="review-network">Mạng ký: Sui Testnet · DeepBookV3</p>
              <dl className="review-assets">
                <div>
                  <dt>Coin gửi</dt>
                  <dd>
                    <strong>{inputCoin.symbol}</strong>
                    <code>{inputCoin.type}</code>
                  </dd>
                </div>
                <div>
                  <dt>Coin nhận</dt>
                  <dd>
                    <strong>{outputCoin.symbol}</strong>
                    <code>{outputCoin.type}</code>
                  </dd>
                </div>
                <div>
                  <dt>Coin trả phí</dt>
                  <dd>
                    <strong>{marketDefinition.fee.symbol} · Testnet</strong>
                    <code>{marketDefinition.fee.type}</code>
                  </dd>
                </div>
              </dl>
              <p>
                Gửi tối đa: {formatUnits(currentReview.quote.amount, inputCoin.decimals)}{' '}
                {inputCoin.symbol}. Hoàn lại:{' '}
                {formatUnits(currentReview.quote.inputRemainder, inputCoin.decimals)}{' '}
                {inputCoin.symbol}.
              </p>
              <p>
                Ước tính nhận: {formatUnits(currentReview.quote.output, outputCoin.decimals)}{' '}
                {outputCoin.symbol}
              </p>
              <p>
                Nhận tối thiểu:{' '}
                <strong>
                  {formatUnits(currentReview.quote.minimum, outputCoin.decimals)}{' '}
                  {outputCoin.symbol}
                </strong>
              </p>
              <p>
                Tác động giá ước tính:{' '}
                <strong>
                  {currentReview.priceImpact
                    ? formatBasisPoints(currentReview.priceImpact.basisPoints)
                    : 'Chưa đủ dữ liệu tham chiếu hai phía'}
                </strong>
              </p>
              <p>
                {currentReview.priceImpact ? (
                  <>
                    Giá tham chiếu: {currentReview.priceImpact.referencePrice}{' '}
                    {marketDefinition.quote.symbol}/{marketDefinition.base.symbol} · mid-price từ
                    best bid/ask DeepBookV3, cập nhật{' '}
                    {Math.max(
                      0,
                      Math.floor((now - currentReview.priceImpact.sourceUpdatedAt) / 1000),
                    )}{' '}
                    giây trước.
                  </>
                ) : (
                  'Thiếu một phía của sổ lệnh; quote vẫn bị giới hạn theo mức trượt giá đã chọn.'
                )}
              </p>
              {impactRequiresConfirmation && currentReview.priceImpact && (
                <label className="impact-confirmation">
                  <input
                    type="checkbox"
                    checked={impactConfirmed}
                    onChange={(event) => setImpactConfirmed(event.target.checked)}
                    disabled={busy}
                    aria-label="Xác nhận tiếp tục với tác động giá trên 1 phần trăm"
                  />
                  Tôi đã xem tác động giá trên 1% và xác nhận tiếp tục.
                </label>
              )}
              <p>
                DEEP cấp cho phí: {formatUnits(currentReview.quote.deepFee, 6)} DEEP (phần dư trả về
                ví).
              </p>
              <p>
                Gas mô phỏng: {formatUnits(currentReview.prepared.gasEstimate, 9)} SUI · Giới hạn
                gas: {formatUnits(GAS_BUDGET, 9)} SUI
              </p>
              <p className="mono address">Người nhận: {currentReview.quote.owner}</p>
              <p>
                {fresh
                  ? `Báo giá còn ${Math.ceil((reviewExpiresAt - now) / 1000)} giây`
                  : 'Báo giá đã hết hạn. Lấy báo giá mới.'}
              </p>
              <button
                onClick={submit}
                disabled={
                  !fresh || busy || !!unresolved || (impactRequiresConfirmation && !impactConfirmed)
                }
              >
                Xác nhận & ký trong ví
              </button>
            </div>
          )}
        </section>
      )}
      {swapWallet}
      {(view === 'all' || view === 'orders' || view === 'terminal' || view === 'funding') && (
        <LimitOrders
          key={marketId}
          tracker={tracker}
          version={marketVersion}
          now={now}
          marketId={marketId}
          spot={view === 'terminal'}
          lotSize={
            market && !marketError && now - market.updatedAt <= 30_000
              ? market.params.lotSize
              : undefined
          }
          fundingOnly={view === 'funding'}
        />
      )}
      {record && view !== 'markets' && view !== 'funding' && (
        <section
          className={`panel full-width ${view === 'terminal' ? 'terminal-status' : view === 'trade' ? 'swap-status' : ''}`}
          aria-label="Giao dịch gần nhất"
          aria-live="polite"
        >
          <h2>Giao dịch gần nhất · Testnet</h2>
          {record.action && <p>{record.action}</p>}
          <p>{TX_STATUS[record.status]}</p>
          {record.status === 'confirmed' && renderFillReceipt()}
          <p className="mono address">Ví: {record.owner}</p>
          <a
            className="mono address"
            href={`https://suiscan.xyz/testnet/tx/${record.digest}`}
            target="_blank"
            rel="noreferrer"
          >
            {record.digest} ↗
          </a>
          {['unknown', 'submitted'].includes(record.status) && (
            <p>
              <button disabled={checking || busy} onClick={() => tracker.check(record)}>
                {checking ? 'Đang kiểm tra…' : 'Kiểm tra lại trạng thái'}
              </button>
            </p>
          )}
          {record.status === 'unknown' && (
            <p>
              <button disabled={checking || busy} onClick={() => continueAnyway(record)}>
                Tiếp tục dù có nguy cơ gửi trùng
              </button>
            </p>
          )}
          {!storageAvailable && (
            <p role="alert">
              Bộ nhớ trình duyệt không khả dụng. Digest đang hiển thị trong thẻ này nhưng có thể
              không còn sau khi tải lại.
            </p>
          )}
        </section>
      )}
      {records.length > 0 && view !== 'markets' && view !== 'funding' && (
        <section className="panel full-width transaction-history" aria-label="Lịch sử giao dịch">
          <h2>Lịch sử giao dịch · {records.length}</h2>
          <ul>
            {[...records].reverse().map((item) => (
              <li key={`${item.network}:${item.owner}:${item.digest}`}>
                <span>{item.action ?? 'Giao dịch'}</span> · {item.network} · Ví{' '}
                <code>{item.owner}</code> ·{' '}
                <span title={TX_STATUS[item.status]}>{transactionHistoryStatus(item.status)}</span>{' '}
                ·{' '}
                <a
                  className="mono address"
                  href={`https://suiscan.xyz/${item.network}/tx/${item.digest}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.digest}
                </a>
                {['unknown', 'submitted', 'awaiting-signature', 'superseded'].includes(
                  item.status,
                ) && (
                  <button disabled={checking || busy} onClick={() => tracker.check(item)}>
                    Kiểm tra
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {view === 'funding' && (record || records.length > 0) && (
        <section
          className={`panel full-width ${activityStyles.section}`}
          aria-label="Lịch sử giao dịch"
        >
          <header className={activityStyles.header}>
            <h2>Hoạt động giao dịch</h2>
            <div className={activityStyles.headerMeta}>
              <span className={activityStyles.network}>Testnet</span>
              <span className={activityStyles.count}>{activityItems.length} giao dịch</span>
            </div>
          </header>
          <table className={activityStyles.table}>
            <thead>
              <tr>
                <th scope="col">Giao dịch</th>
                <th scope="col">Thời gian</th>
                <th scope="col">Ví</th>
                <th scope="col">Mã giao dịch</th>
                <th scope="col">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {activityItems.map((item, index) => {
                const isLatest = index === 0;
                const isFocused = record?.digest === item.digest && record.owner === item.owner;
                return (
                  <tr
                    className={`${activityStyles.item} ${isLatest ? activityStyles.latest : ''}`}
                    key={`${item.network}:${item.owner}:${item.digest}`}
                  >
                    <td data-label="Giao dịch">
                      <div className={activityStyles.titleGroup}>
                        <strong>{item.action ?? 'Giao dịch'}</strong>
                        {isLatest && <span className={activityStyles.latestLabel}>Mới nhất</span>}
                      </div>
                    </td>
                    <td data-label="Thời gian">
                      {new Date(item.updatedAt).toLocaleString('vi-VN')}
                    </td>
                    <td data-label="Ví">
                      <span
                        className={activityStyles.wallet}
                        aria-label={`Ví đầy đủ ${item.owner}`}
                      >
                        <code title={item.owner}>{shorten(item.owner)}</code>
                      </span>
                    </td>
                    <td data-label="Mã giao dịch">
                      <a
                        className={activityStyles.digest}
                        href={`https://suiscan.xyz/${item.network}/tx/${item.digest}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Mở Digest ${item.digest} trên SuiScan, mở tab mới`}
                        title={`Digest đầy đủ: ${item.digest}`}
                      >
                        <code>{shorten(item.digest)}</code> ↗
                      </a>
                    </td>
                    <td data-label="Trạng thái" className={activityStyles.statusCell}>
                      <span
                        className={`${activityStyles.status} ${transactionStatusClass(item.status)}`}
                        title={TX_STATUS[item.status]}
                      >
                        <span aria-hidden="true" className={activityStyles.statusDot} />
                        {transactionHistoryStatus(item.status)}
                      </span>
                      {isFocused && item.status === 'confirmed' && renderFillReceipt()}
                      {['unknown', 'submitted', 'awaiting-signature', 'superseded'].includes(
                        item.status,
                      ) && (
                        <div className={activityStyles.actions}>
                          {item.status === 'superseded' && (
                            <p role="status">
                              Giao dịch cũ vẫn có thể hoàn tất. Kiểm tra Digest trước khi tiếp tục
                              giao dịch khác.
                            </p>
                          )}
                          <button disabled={checking || busy} onClick={() => tracker.check(item)}>
                            {isFocused && checking ? 'Đang kiểm tra…' : 'Kiểm tra trạng thái'}
                          </button>
                          {isFocused && item.status === 'unknown' && (
                            <button
                              disabled={checking || busy}
                              onClick={() => continueAnyway(item)}
                            >
                              Tiếp tục dù có nguy cơ gửi trùng
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!storageAvailable && (
            <p className={activityStyles.storageWarning} role="alert">
              Bộ nhớ trình duyệt không khả dụng. Digest đang hiển thị trong thẻ này nhưng có thể
              không còn sau khi tải lại.
            </p>
          )}
        </section>
      )}
      {(view === 'all' || view === 'markets') && (
        <section id="markets" className="panel" aria-labelledby="market-heading">
          <div className="row">
            <h2 id="market-heading">
              {marketDefinition.base.symbol} / {marketDefinition.quote.symbol}
            </h2>
            <button onClick={() => setMarketVersion((value) => value + 1)}>
              Làm mới thị trường
            </button>
          </div>
          <p>
            DeepBookV3 · Testnet ·{' '}
            <a
              href={`https://suiscan.xyz/testnet/object/${marketDefinition.pool}`}
              target="_blank"
              rel="noreferrer"
            >
              Pool đã đối chiếu SDK ↗
            </a>
          </p>
          {marketError ? (
            <p role="alert">Không đọc được thị trường. Dữ liệu cũ không dùng để giao dịch.</p>
          ) : !market ? (
            <p role="status">Đang xác minh pool và tải sổ lệnh…</p>
          ) : (
            <p>
              Cập nhật {Math.max(0, Math.floor((now - market.updatedAt) / 1000))} giây trước{' '}
              {now - market.updatedAt > 30_000 ? '· Dữ liệu cũ, hãy làm mới' : ''}
            </p>
          )}
          {market && !marketError && (
            <>
              {view === 'markets' && <MarketDepthChart market={market} />}
              <div className="book-grid">
                {(['ask', 'bid'] as const).map((kind) => (
                  <div key={kind} className={`book-side book-${kind}`}>
                    <h3>{kind === 'bid' ? 'Bên mua' : 'Bên bán'}</h3>
                    {market.book[`${kind}_prices`].length === 0 ? (
                      <p>Chưa có thanh khoản.</p>
                    ) : (
                      <table>
                        <thead>
                          <tr>
                            <th>Giá ({marketDefinition.quote.symbol})</th>
                            <th>Số lượng ({marketDefinition.base.symbol})</th>
                          </tr>
                        </thead>
                        <tbody>
                          {market.book[`${kind}_prices`]
                            .map((price, index) => ({
                              price,
                              size: market.book[`${kind}_quantities`][index],
                            }))
                            .sort((a, b) => b.price - a.price)
                            .map(({ price, size }, index) => (
                              <tr key={index}>
                                <td>{price}</td>
                                <td>{size}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ))}
              </div>
              <p>
                Lot size: {market.params.lotSize} {marketDefinition.base.symbol} · Minimum size:{' '}
                {market.params.minSize} {marketDefinition.base.symbol}
              </p>
              <details>
                <summary>Coin type được phép</summary>
                {allowlistedCoins(marketId).map((coin) => (
                  <p className="mono address" key={coin.type}>
                    {coin.symbol}: {coin.type}
                  </p>
                ))}
              </details>
            </>
          )}
        </section>
      )}
      {view === 'terminal' && (
        <SpotMarketPanels
          marketId={marketId}
          baseSymbol={marketDefinition.base.symbol}
          quoteSymbol={marketDefinition.quote.symbol}
          live={live}
          liveFills={liveFills}
          liveVersion={liveVersion}
          depth={
            marketError ? (
              <p role="status">Độ sâu chưa sẵn sàng. Dùng nút làm mới thị trường để thử lại.</p>
            ) : !market ? (
              <p role="status">Đang tải độ sâu sổ lệnh…</p>
            ) : market.book.bid_prices.length + market.book.ask_prices.length === 0 ? (
              <p role="status">Chưa có thanh khoản để dựng đồ thị độ sâu.</p>
            ) : (
              <MarketDepthChart market={market} />
            )
          }
          book={
            marketError ? (
              <p role="alert">Không đọc được thị trường. Dữ liệu cũ không dùng để giao dịch.</p>
            ) : !market ? (
              <p role="status">Đang xác minh pool và tải sổ lệnh…</p>
            ) : (
              <>
                <SpotOrderBook
                  baseSymbol={marketDefinition.base.symbol}
                  quoteSymbol={marketDefinition.quote.symbol}
                  bids={market.book.bid_prices.map((price, i) => ({
                    price,
                    size: market.book.bid_quantities[i]!,
                  }))}
                  asks={market.book.ask_prices.map((price, i) => ({
                    price,
                    size: market.book.ask_quantities[i]!,
                  }))}
                />
                <p className="book-params">
                  Lot size: {market.params.lotSize} {marketDefinition.base.symbol} · Minimum size:{' '}
                  {market.params.minSize} {marketDefinition.base.symbol}
                </p>
                <details className="book-coin-types">
                  <summary>Coin type được phép</summary>
                  {allowlistedCoins(marketId).map((coin) => (
                    <p className="mono address" key={coin.type}>
                      {coin.symbol}: {coin.type}
                    </p>
                  ))}
                </details>
              </>
            )
          }
        />
      )}
    </>
  );
}
