'use client';

import { useState } from 'react';
import { formatUnits, parseUnits } from '../lib/amounts';
import { demoAvailable } from '../lib/demo-spot-orders';
import { useDemoWallet } from './demo-wallet';
import type { Side } from '../lib/deepbook';
import styles from '../app/swap/swap.module.css';

const precision = { SUI: 9, DBUSDC: 6 };
const feeBps = 20n;

export function SwapDemo() {
  const [side, setSide] = useState<Side>('buy');
  const [quantity, setQuantity] = useState('');
  const [slippage, setSlippage] = useState(50);
  const [wallet, setWallet] = useDemoWallet();
  const balances = demoAvailable(wallet);
  const [review, setReview] = useState<{ amount: bigint; received: bigint; minimum: bigint }>();
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const from = side === 'buy' ? 'DBUSDC' : 'SUI';
  const to = side === 'buy' ? 'SUI' : 'DBUSDC';
  const price = BigInt(Math.round(wallet.market.trades[0]!.price * 10000));
  const print = (amount: bigint, coin: typeof from) => formatUnits(amount, precision[coin]);
  function estimate(amount: bigint) {
    const gross = side === 'buy' ? (amount * 10_000_000n) / price : (amount * price) / 10_000_000n;
    return (gross * (10_000n - feeBps)) / 10_000n;
  }

  function invalidate() {
    setReview(undefined);
    setError('');
    setReceipt('');
  }

  return (
    <section className="panel" aria-labelledby="demo-swap-title">
      <h2 id="demo-swap-title">Đổi token</h2>
      <p className={styles.hint}>
        Giá mô phỏng 1 SUI = {formatUnits(price, 4)} DBUSDC · Phí 0,2% tính vào số nhận.
      </p>
      <form
        className="trade-form"
        onSubmit={(event) => {
          event.preventDefault();
          invalidate();
          try {
            const amount = parseUnits(quantity, precision[from]);
            if (amount > balances[from]) throw new Error('Số lượng vượt quá số dư demo.');
            const received = estimate(amount);
            const minimum = (received * BigInt(10000 - slippage)) / 10000n;
            if (minimum === 0n) throw new Error('Số lượng quá nhỏ để báo giá.');
            setReview({ amount, received, minimum });
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Không tạo được báo giá.');
          }
        }}
      >
        <label>
          Số lượng {from}
          <input
            inputMode="decimal"
            placeholder="0.00"
            value={quantity}
            onChange={(event) => {
              setQuantity(event.target.value);
              invalidate();
            }}
            aria-describedby="demo-swap-balance"
          />
        </label>
        <div className={styles.balanceLine}>
          <small id="demo-swap-balance">
            Khả dụng {print(balances[from], from)} {from}
          </small>
          <button
            type="button"
            onClick={() => {
              setQuantity(print(balances[from], from));
              invalidate();
            }}
          >
            Tối đa
          </button>
        </div>
        <div className="swap-output">
          <button
            type="button"
            aria-label="Đảo chiều giao dịch"
            onClick={() => {
              setSide(side === 'buy' ? 'sell' : 'buy');
              setQuantity('');
              invalidate();
            }}
          >
            ⇅
          </button>
          <span>Nhận ước tính · {to}</span>
          <output>{review ? print(review.received, to) : '—'}</output>
        </div>
        <label>
          Trượt giá tối đa
          <select
            value={slippage}
            onChange={(event) => {
              setSlippage(Number(event.target.value));
              invalidate();
            }}
          >
            <option value={10}>0,1%</option>
            <option value={50}>0,5%</option>
            <option value={100}>1%</option>
          </select>
        </label>
        <button type="submit" disabled={!quantity.trim()}>
          Lấy báo giá demo
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {review && (
        <section className={styles.review} aria-label="Xem lại báo giá demo">
          <h3>Xem lại báo giá</h3>
          <dl>
            <div>
              <dt>Gửi</dt>
              <dd>
                {print(review.amount, from)} {from}
              </dd>
            </div>
            <div>
              <dt>Nhận ước tính</dt>
              <dd>
                {print(review.received, to)} {to}
              </dd>
            </div>
            <div>
              <dt>Nhận tối thiểu</dt>
              <dd>
                {print(review.minimum, to)} {to}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={() => {
              if (review.amount > balances[from]) {
                setReview(undefined);
                setError('Số dư khả dụng đã thay đổi. Hãy lấy báo giá mới.');
                return;
              }
              const received = estimate(review.amount);
              if (received < review.minimum) {
                setReview(undefined);
                setError('Giá đã vượt mức trượt giá. Hãy lấy báo giá mới.');
                return;
              }
              const swap = { from, to, amount: review.amount, received } as const;
              setWallet((previous) => {
                if (swap.amount > demoAvailable(previous)[from]) return previous;
                return {
                  ...previous,
                  balances: {
                    ...previous.balances,
                    [from]: previous.balances[from] - swap.amount,
                    [to]: previous.balances[to] + swap.received,
                  },
                  swaps: [
                    ...previous.swaps,
                    { ...swap, id: (previous.swaps.at(-1)?.id ?? 0) + 1 },
                  ].slice(-30),
                };
              });
              setReceipt(
                `Đã mô phỏng đổi ${print(review.amount, from)} ${from} sang ${print(received, to)} ${to}.`,
              );
              setQuantity('');
              setReview(undefined);
            }}
          >
            Xác nhận mô phỏng
          </button>
        </section>
      )}
      {receipt && <p role="status">{receipt}</p>}
    </section>
  );
}
