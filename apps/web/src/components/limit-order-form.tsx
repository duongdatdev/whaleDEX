'use client';

import {
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState } from 'react';
import { WalletControlLoader } from './wallet-control-loader';
import { formatUnits, parseUnits } from '../lib/amounts';
import { GAS_BUDGET, getMarket, type MarketId } from '../lib/deepbook';
import {
  prepareLimitOrder,
  OrderFundingError,
  priceDecimals,
  type LimitOrderInput,
  type TradingAccount,
} from '../lib/deepbook-orders';
import type { TradingTransaction } from './use-trading-transaction';
import { SpotFundingHint, type FundingShortfall } from './spot-funding-hint';

function decimal(value: string, places: number) {
  try {
    return parseUnits(value, places);
  } catch {
    return undefined;
  }
}

export function LimitOrderForm({
  account,
  tracker,
  now,
  disabled = false,
  spot = false,
  lotSize,
  marketId = 'SUI_DBUSDC',
  draft,
}: {
  account?: TradingAccount;
  tracker: TradingTransaction;
  now: number;
  disabled?: boolean;
  spot?: boolean;
  lotSize?: number;
  marketId?: MarketId;
  draft?: Pick<LimitOrderInput, 'side' | 'price' | 'quantity' | 'replaceOrderId'>;
}) {
  const client = useCurrentClient();
  const kit = useDAppKit();
  const wallet = useCurrentAccount();
  const network = useCurrentNetwork();
  const walletReady = !!wallet && network === 'testnet' && wallet.chains.includes('sui:testnet');
  const marketInfo = getMarket(marketId);
  const [input, setInput] = useState<LimitOrderInput>({
    side: 'buy',
    price: '',
    quantity: '',
    postOnly: false,
    hours: 24,
  });
  const [review, setReview] = useState<
    Awaited<ReturnType<typeof prepareLimitOrder>> & { accountVersion: number }
  >();
  const [message, setMessage] = useState('');
  const [shortfall, setShortfall] = useState<{ kind: FundingShortfall; canDeposit: boolean }>();
  const [market, setMarket] = useState(false);
  const [slippageBps, setSlippageBps] = useState(50);
  const [preparing, setPreparing] = useState(false);
  const request = useRef(0);
  const lock = useRef(false);
  const busy = disabled || preparing || tracker.busy || tracker.unresolved;
  const currentReview = review?.accountVersion === account?.updatedAt ? review : undefined;
  const token = input.side === 'buy' ? marketInfo.quote.symbol : marketInfo.base.symbol;
  const balance = account?.available[token];
  const decimals = priceDecimals(marketId);
  const price = market ? undefined : decimal(input.price, decimals);
  const quantity = decimal(input.quantity, marketInfo.base.decimals);
  const total =
    price !== undefined && quantity !== undefined
      ? (price * quantity + 999999999n) / 1000000000n
      : undefined;
  const rawMax =
    balance === undefined
      ? undefined
      : input.side === 'sell'
        ? balance
        : price
          ? (balance * 1000000000n) / price
          : undefined;
  const lot =
    lotSize === undefined
      ? undefined
      : decimal(lotSize.toFixed(marketInfo.base.decimals), marketInfo.base.decimals);
  const maxQuantity = rawMax !== undefined && lot ? (rawMax / lot) * lot : undefined;
  const maxLots = lot && maxQuantity ? maxQuantity / lot : 0n;
  const steps = maxLots && maxLots < 100n ? maxLots : 100n;
  const allocation = maxQuantity && quantity ? (quantity * 100n) / maxQuantity : 0n;
  const position =
    maxQuantity && quantity ? (quantity * steps + maxQuantity - 1n) / maxQuantity : 0n;
  function change(patch: Partial<LimitOrderInput>) {
    request.current++;
    setInput((value) => ({ ...value, ...patch }));
    setReview(undefined);
    setMessage('');
    setShortfall(undefined);
  }
  useEffect(() => {
    if (!draft) return;
    const id = ++request.current;
    queueMicrotask(() => {
      if (id !== request.current) return;
      setMarket(false);
      setInput((value) => ({ ...value, ...draft, postOnly: false }));
      setReview(undefined);
      setMessage('');
      setShortfall(undefined);
    });
  }, [draft]);
  useEffect(() => {
    const generation = request;
    let previous = kit.stores.$connection.get().account;
    const unsubscribe = kit.stores.$connection.subscribe(({ account }) => {
      if (account === previous) return;
      previous = account;
      generation.current++;
      setReview(undefined);
      setShortfall(undefined);
    });
    return () => {
      generation.current++;
      unsubscribe();
    };
  }, [kit]);
  async function preview() {
    if (!account || lock.current || busy) return;
    lock.current = true;
    setPreparing(true);
    setMessage('');
    setShortfall(undefined);
    setReview(undefined);
    const id = ++request.current;
    try {
      const prepared = await prepareLimitOrder(
        client,
        account.owner,
        account.manager,
        market ? { side: input.side, quantity: input.quantity, slippageBps } : input,
        marketId,
      );
      if (id === request.current && kit.stores.$connection.get().account?.address === account.owner)
        setReview({ ...prepared, accountVersion: account.updatedAt });
    } catch (error) {
      if (id === request.current) {
        if (spot && error instanceof OrderFundingError)
          setShortfall({ kind: error.kind, canDeposit: error.canDeposit });
        setMessage(
          error instanceof Error && !/https?:/.test(error.message)
            ? error.message
            : 'Không thể mô phỏng lệnh. Làm mới tài khoản và thử lại.',
        );
      }
    } finally {
      lock.current = false;
      setPreparing(false);
    }
  }
  async function sign() {
    if (!currentReview || lock.current || busy) return;
    lock.current = true;
    try {
      await tracker.execute({
        ...currentReview,
        ...(spot
          ? {
              spotOrder: {
                manager: currentReview.intent.manager,
                clientOrderId: currentReview.intent.clientOrderId,
                market: marketId,
              },
            }
          : {}),
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể yêu cầu ký.');
    } finally {
      lock.current = false;
      setReview(undefined);
    }
  }
  return (
    <div id="limit-order" className="limit-ticket" aria-labelledby="limit-heading">
      {spot && !account ? (
        <h2 id="limit-heading">Đặt lệnh Spot</h2>
      ) : (
        <h3 id="limit-heading">
          {spot
            ? 'Đặt lệnh Spot'
            : `Đặt lệnh giới hạn · ${marketInfo.base.symbol} / ${marketInfo.quote.symbol}`}
        </h3>
      )}
      <p>
        {market
          ? 'Market khớp ngay trong giới hạn giá bảo vệ. Phần chưa khớp sẽ bị hủy.'
          : 'Limit có thể khớp ở giá đã chọn hoặc tốt hơn. Post-only chỉ đặt lệnh chờ.'}
      </p>
      <form
        className="trade-form account-form"
        onSubmit={(e) => {
          e.preventDefault();
          preview();
        }}
      >
        <div className="type-tabs" role="group" aria-label="Loại lệnh">
          {spot && (
            <button
              type="button"
              aria-pressed={market}
              disabled={busy}
              onClick={() => {
                setMarket(true);
                change({});
              }}
            >
              Market
            </button>
          )}
          <button
            type="button"
            aria-pressed={!market && !input.postOnly}
            disabled={busy}
            onClick={() => {
              setMarket(false);
              change({ postOnly: false });
            }}
          >
            Limit
          </button>
          <button
            type="button"
            aria-pressed={!market && input.postOnly}
            disabled={busy}
            onClick={() => {
              setMarket(false);
              change({ postOnly: true });
            }}
          >
            Post-only
          </button>
        </div>
        <div className="side-toggle" role="group" aria-label="Chiều lệnh">
          <button
            type="button"
            data-side="buy"
            aria-pressed={input.side === 'buy'}
            disabled={busy}
            onClick={() => change({ side: 'buy' })}
          >
            Mua {marketInfo.base.symbol}
          </button>
          <button
            type="button"
            data-side="sell"
            aria-pressed={input.side === 'sell'}
            disabled={busy}
            onClick={() => change({ side: 'sell' })}
          >
            Bán {marketInfo.base.symbol}
          </button>
        </div>
        {market ? (
          <label>
            Trượt giá tối đa
            <select
              value={slippageBps}
              disabled={busy}
              onChange={(e) => {
                setSlippageBps(Number(e.target.value));
                change({});
              }}
            >
              <option value={10}>0,1%</option>
              <option value={50}>0,5%</option>
              <option value={100}>1%</option>
            </select>
          </label>
        ) : (
          <label>
            Giá giới hạn ({marketInfo.quote.symbol}/{marketInfo.base.symbol})
            <input
              inputMode="decimal"
              value={input.price}
              required
              disabled={busy}
              onChange={(e) => change({ price: e.target.value })}
            />
          </label>
        )}
        <label>
          Số lượng lệnh ({marketInfo.base.symbol})
          <input
            inputMode="decimal"
            value={input.quantity}
            required
            disabled={busy}
            onChange={(e) => change({ quantity: e.target.value })}
          />
        </label>
        {spot && !market && (
          <label className="allocation">
            <input
              type="range"
              min="0"
              max={Number(steps)}
              aria-valuetext={String(allocation) + '%'}
              aria-label="Tỷ lệ số dư khả dụng"
              disabled={busy || !maxQuantity}
              value={Number(position > steps ? steps : position)}
              onChange={(event) => {
                if (!lot || !maxQuantity) return;
                const lots = (maxLots * BigInt(event.target.value)) / steps;
                change({ quantity: lots ? formatUnits(lots * lot, marketInfo.base.decimals) : '' });
              }}
            />
            <span>{String(allocation)}%</span>
          </label>
        )}
        {!market && (
          <label>
            Thời hạn lệnh
            <select
              value={input.hours}
              disabled={busy}
              onChange={(e) =>
                change({ hours: Number(e.target.value) as LimitOrderInput['hours'] })
              }
            >
              <option value={1}>1 giờ</option>
              <option value={24}>24 giờ</option>
              <option value={168}>7 ngày</option>
            </select>
          </label>
        )}
        {spot && !wallet ? (
          <div className="ticket-connect">
            <WalletControlLoader />
          </div>
        ) : (
          <button disabled={!account || busy || (!market && !input.price) || !input.quantity}>
            {!wallet
              ? 'Cần kết nối ví Testnet'
              : !walletReady
                ? 'Chuyển ví sang Sui Testnet'
                : !account
                  ? 'Cần tài khoản giao dịch'
                  : preparing
                    ? 'Đang mô phỏng lệnh…'
                    : market
                      ? 'Xem lại lệnh IOC'
                      : input.replaceOrderId
                        ? 'Xem lại lệnh thay thế'
                        : 'Xem lại lệnh giới hạn'}
          </button>
        )}
        {spot && wallet && walletReady && !account && (
          <p className="spot-account-hint">
            Ví chưa có tài khoản giao dịch. Mở tab Số dư bên dưới để tạo tài khoản rồi nạp token đặt
            lệnh.
          </p>
        )}
      </form>
      {spot && (
        <dl className="ticket-summary">
          <div>
            <dt>Khả dụng</dt>
            <dd>
              {balance === undefined
                ? '—'
                : `${formatUnits(balance, input.side === 'buy' ? marketInfo.quote.decimals : marketInfo.base.decimals)} ${token}`}
              {!market && maxQuantity !== undefined && maxQuantity > 0n && (
                <button
                  type="button"
                  className="ticket-max"
                  disabled={busy}
                  onClick={() =>
                    change({ quantity: formatUnits(maxQuantity, marketInfo.base.decimals) })
                  }
                >
                  Tối đa theo số dư
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>{market ? 'Loại khớp' : 'Tổng theo giá Limit'}</dt>
            <dd>
              {market
                ? 'IOC'
                : total === undefined
                  ? '—'
                  : `${formatUnits(total, marketInfo.quote.decimals)} ${marketInfo.quote.symbol}`}
            </dd>
          </div>
          <div>
            <dt>Phí mạng và phí lệnh</dt>
            <dd>Xem khi mô phỏng</dd>
          </div>
        </dl>
      )}
      {message && <p role="alert">{message}</p>}
      {shortfall && (
        <SpotFundingHint kind={shortfall.kind} token={token} canDeposit={shortfall.canDeposit} />
      )}
      {currentReview && (
        <div
          className="review"
          aria-label={
            currentReview.replacedOrder ? 'Xem lại thay thế lệnh' : 'Xem lại lệnh giới hạn'
          }
        >
          <h3>
            {currentReview.intent.immediate ? 'Lệnh IOC' : currentReview.action} · Sui Testnet
          </h3>
          {currentReview.replacedOrder && (
            <p role="status">
              Cùng một giao dịch sẽ hủy lệnh #{currentReview.replacedOrder.id} rồi đặt lệnh mới. Nếu
              mô phỏng hoặc ký thất bại, lệnh cũ vẫn giữ nguyên.
            </p>
          )}
          <dl className="order-details">
            <div>
              <dt>{currentReview.intent.immediate ? 'Giá bảo vệ' : 'Giá giới hạn'}</dt>
              <dd>
                {formatUnits(currentReview.intent.price, decimals)} {marketInfo.quote.symbol}/
                {marketInfo.base.symbol}
              </dd>
            </div>
            <div>
              <dt>Số lượng</dt>
              <dd>
                {formatUnits(currentReview.intent.quantity, marketInfo.base.decimals)}{' '}
                {marketInfo.base.symbol}
              </dd>
            </div>
            <div>
              <dt>Giá trị tại giá giới hạn hoặc giá bảo vệ</dt>
              <dd>
                {formatUnits(currentReview.quoteAmount, marketInfo.quote.decimals)}{' '}
                {marketInfo.quote.symbol}
              </dd>
            </div>
            <div>
              <dt>
                DEEP dự phòng phí{' '}
                {currentReview.intent.immediate
                  ? 'taker'
                  : currentReview.intent.postOnly
                    ? 'maker'
                    : 'maker/taker'}
              </dt>
              <dd>{formatUnits(currentReview.deepFee, 6)} DEEP</dd>
            </div>
            <div>
              <dt>Gas mô phỏng / giới hạn</dt>
              <dd>
                {formatUnits(currentReview.gasEstimate, 9)} / {formatUnits(GAS_BUDGET, 9)} SUI
              </dd>
            </div>
            <div>
              <dt>Hết hạn lệnh</dt>
              <dd>{new Date(currentReview.intent.expiration).toLocaleString('vi-VN')}</dd>
            </div>
            <div>
              <dt>Tick / lot / minimum</dt>
              <dd>
                {formatUnits(currentReview.rules.tick, decimals)} {marketInfo.quote.symbol} /{' '}
                {formatUnits(currentReview.rules.lot, marketInfo.base.decimals)} /{' '}
                {formatUnits(currentReview.rules.minimum, marketInfo.base.decimals)}{' '}
                {marketInfo.base.symbol}
              </dd>
            </div>
          </dl>
          <p className="mono address">
            Ví sở hữu: {currentReview.intent.owner}
            <br />
            Manager ID: {currentReview.intent.manager}
            <br />
            Client order ID: {currentReview.intent.clientOrderId}
          </p>
          <p>
            Không tự khớp với lệnh của cùng tài khoản (Cancel Taker). Phí thực tế do DeepBook xác
            định khi thực thi. Giao dịch được xác nhận không đảm bảo có lệnh chờ; kiểm tra lệnh mở
            và Explorer sau khi ký.
          </p>
          <p>
            {now < currentReview.expiresAt
              ? `Bản xem lại còn ${Math.ceil((currentReview.expiresAt - now) / 1000)} giây.`
              : 'Bản xem lại hết hạn. Mô phỏng lại trước khi ký.'}
          </p>
          <div className="row">
            <button disabled={busy || now >= currentReview.expiresAt} onClick={sign}>
              {currentReview.replacedOrder ? 'Xác nhận thay thế & ký' : 'Xác nhận đặt lệnh & ký'}
            </button>
            <button disabled={preparing || tracker.busy} onClick={() => setReview(undefined)}>
              Đóng xem lại lệnh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
