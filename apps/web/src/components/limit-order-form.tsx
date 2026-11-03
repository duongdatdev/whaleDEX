'use client';

import { useCurrentClient, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState } from 'react';
import { formatUnits, parseUnits } from '../lib/amounts';
import { GAS_BUDGET } from '../lib/deepbook';
import {
  prepareLimitOrder,
  OrderFundingError,
  PRICE_DECIMALS,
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
}: {
  account?: TradingAccount;
  tracker: TradingTransaction;
  now: number;
  disabled?: boolean;
  spot?: boolean;
  lotSize?: number;
}) {
  const client = useCurrentClient();
  const kit = useDAppKit();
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
  const token = input.side === 'buy' ? 'DBUSDC' : 'SUI';
  const balance = account?.available[token];
  const price = market ? undefined : decimal(input.price, PRICE_DECIMALS);
  const quantity = decimal(input.quantity, 9);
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
  const lot = lotSize === undefined ? undefined : decimal(lotSize.toFixed(9), 9);
  const maxQuantity = rawMax !== undefined && lot ? (rawMax / lot) * lot : undefined;
  function change(patch: Partial<LimitOrderInput>) {
    request.current++;
    setInput((value) => ({ ...value, ...patch }));
    setReview(undefined);
    setMessage('');
    setShortfall(undefined);
  }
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
        <h3 id="limit-heading">{spot ? 'Đặt lệnh Spot' : 'Đặt lệnh giới hạn · SUI / DBUSDC'}</h3>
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
        <label>
          Chiều lệnh
          <select
            value={input.side}
            disabled={busy}
            onChange={(e) => change({ side: e.target.value as 'buy' | 'sell' })}
          >
            <option value="buy">Mua SUI bằng DBUSDC</option>
            <option value="sell">Bán SUI lấy DBUSDC</option>
          </select>
        </label>
        <label>
          Loại lệnh
          <select
            value={market ? 'market' : input.postOnly ? 'post-only' : 'limit'}
            disabled={busy}
            onChange={(e) => {
              setMarket(e.target.value === 'market');
              change(
                e.target.value === 'market' ? {} : { postOnly: e.target.value === 'post-only' },
              );
            }}
          >
            <option value="limit">Limit</option>
            {spot && <option value="market">Market</option>}
            <option value="post-only">Post-only · Chỉ Maker</option>
          </select>
        </label>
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
            Giá giới hạn (DBUSDC/SUI)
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
          Số lượng lệnh (SUI)
          <input
            inputMode="decimal"
            value={input.quantity}
            required
            disabled={busy}
            onChange={(e) => change({ quantity: e.target.value })}
          />
        </label>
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
        <button disabled={!account || busy || (!market && !input.price) || !input.quantity}>
          {!account
            ? 'Cần kết nối ví Testnet'
            : preparing
              ? 'Đang mô phỏng lệnh…'
              : market
                ? 'Xem lại lệnh Market'
                : 'Xem lại lệnh giới hạn'}
        </button>
      </form>
      {spot && (
        <dl className="ticket-summary">
          <div>
            <dt>Khả dụng</dt>
            <dd>
              {balance === undefined
                ? '—'
                : `${formatUnits(balance, token === 'SUI' ? 9 : 6)} ${token}`}
              {!market && maxQuantity !== undefined && maxQuantity > 0n && (
                <button
                  type="button"
                  className="ticket-max"
                  disabled={busy}
                  onClick={() => change({ quantity: formatUnits(maxQuantity, 9) })}
                >
                  Tối đa theo số dư
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>Tổng theo giá Limit</dt>
            <dd>{total === undefined ? '—' : `${formatUnits(total, PRICE_DECIMALS)} DBUSDC`}</dd>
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
        <div className="review" aria-label="Xem lại lệnh giới hạn">
          <h3>{currentReview.action} · Sui Testnet</h3>
          <dl className="order-details">
            <div>
              <dt>{currentReview.intent.immediate ? 'Giá bảo vệ' : 'Giá giới hạn'}</dt>
              <dd>{formatUnits(currentReview.intent.price, PRICE_DECIMALS)} DBUSDC/SUI</dd>
            </div>
            <div>
              <dt>Số lượng</dt>
              <dd>{formatUnits(currentReview.intent.quantity, 9)} SUI</dd>
            </div>
            <div>
              <dt>Giá trị tại giá giới hạn hoặc giá bảo vệ</dt>
              <dd>{formatUnits(currentReview.quoteAmount, 6)} DBUSDC</dd>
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
                {formatUnits(currentReview.rules.tick, PRICE_DECIMALS)} DBUSDC /{' '}
                {formatUnits(currentReview.rules.lot, 9)} /{' '}
                {formatUnits(currentReview.rules.minimum, 9)} SUI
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
              Xác nhận đặt lệnh & ký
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
