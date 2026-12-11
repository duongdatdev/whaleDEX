'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { formatUnits, parseUnits } from '../lib/amounts';
import { GAS_BUDGET, getMarket, type MarketId, type Side, type SwapQuote } from '../lib/deepbook';
import styles from './swap-balance-summary.module.css';

type BalanceSnapshot = {
  owner: string;
  network: string;
  requestKey: string;
  balances?: Record<string, bigint>;
  error: boolean;
};

export function SwapBalanceSummary({
  client,
  owner,
  side,
  amount,
  refreshVersion,
  review,
  marketId = 'SUI_DBUSDC',
}: {
  client: SuiGrpcClient;
  owner?: string;
  side: Side;
  amount: string;
  refreshVersion: number;
  review?: { quote: SwapQuote };
  marketId?: MarketId;
}) {
  const [snapshot, setSnapshot] = useState<BalanceSnapshot>();
  const [refresh, setRefresh] = useState(0);
  const market = getMarket(marketId);
  const inputCoin = side === 'buy' ? market.quote : market.base;
  const requestKey = `${refresh}:${refreshVersion}:${marketId}`;
  const current =
    snapshot &&
    owner &&
    snapshot.owner === owner &&
    snapshot.network === client.network &&
    snapshot.requestKey === requestKey
      ? snapshot.balances
      : undefined;
  const error =
    !!snapshot &&
    !!owner &&
    snapshot.owner === owner &&
    snapshot.network === client.network &&
    snapshot.requestKey === requestKey &&
    snapshot.error;

  useEffect(() => {
    if (!owner || client.network !== 'testnet') return;
    let active = true;
    const coins = [market.base, market.quote, market.fee, getMarket('SUI_DBUSDC').base];
    const uniqueCoins = [...new Map(coins.map((coin) => [coin.type, coin])).values()];
    Promise.all(
      uniqueCoins.map(async (coin) => {
        const result = await client.core.getBalance({ owner, coinType: coin.type });
        return [coin.type, BigInt(result.balance.balance)] as const;
      }),
    )
      .then((entries) => {
        if (active) {
          setSnapshot({
            owner,
            network: client.network,
            requestKey,
            error: false,
            balances: Object.fromEntries(entries),
          });
        }
      })
      .catch(() => {
        if (active) setSnapshot({ owner, network: client.network, requestKey, error: true });
      });
    return () => {
      active = false;
    };
  }, [client, market, owner, requestKey]);

  const inputBalance = current?.[inputCoin.type];
  const suiCoin = getMarket('SUI_DBUSDC').base;
  const deepCoin = market.fee;
  const suiBalance = current?.[suiCoin.type];
  const deepBalance = current?.[deepCoin.type];
  const reviewed =
    review && review.quote.owner === owner && review.quote.marketId === marketId
      ? review
      : undefined;
  let amountIn = 0n;
  try {
    if (amount) amountIn = parseUnits(amount, inputCoin.decimals);
  } catch {
    amountIn = 0n;
  }
  const inputRequired = reviewed?.quote.amount ?? amountIn;
  const deepRequired = reviewed?.quote.deepFee ?? 0n;
  const inputGap = inputBalance !== undefined && !!inputRequired && inputRequired > inputBalance;
  const gasGap =
    suiBalance !== undefined &&
    suiBalance < GAS_BUDGET + (inputCoin.type === suiCoin.type ? inputRequired : 0n);
  const deepGap =
    deepBalance !== undefined && inputCoin.type === deepCoin.type
      ? deepBalance < inputRequired + deepRequired
      : deepBalance !== undefined && deepBalance < deepRequired;

  return (
    <section className={styles.summary} aria-label="Số dư cần cho giao dịch" aria-live="polite">
      {owner ? (
        current ? (
          <>
            <div className={styles.values}>
              <span>
                Số dư {inputCoin.symbol}: {formatUnits(inputBalance ?? 0n, inputCoin.decimals)}
              </span>
              <span>
                SUI cho gas: {formatUnits(suiBalance ?? 0n, suiCoin.decimals)} (dự phòng{' '}
                {formatUnits(GAS_BUDGET, suiCoin.decimals)})
              </span>
              <span>DEEP: {formatUnits(deepBalance ?? 0n, deepCoin.decimals)}</span>
            </div>
            {inputGap && (
              <p role="alert">
                Thiếu {inputCoin.symbol} cho số lượng này.{' '}
                <Link href="/help#get-testnet-tokens">Xem cách nhận token Testnet.</Link>
              </p>
            )}
            {gasGap && (
              <p role="alert">
                SUI chưa đủ cho input và dự phòng gas.{' '}
                <a href="https://faucet.sui.io/?network=testnet" target="_blank" rel="noreferrer">
                  Mở Sui Faucet ↗
                </a>
              </p>
            )}
            {deepGap && (
              <p role="alert">
                Thiếu DEEP để trả phí giao dịch.{' '}
                <Link href="/help#get-testnet-tokens">Xem cách nhận DEEP.</Link>
              </p>
            )}
          </>
        ) : error ? (
          <p role="alert">
            Không đọc được số dư ví.{' '}
            <button
              type="button"
              className="wallet-secondary-action"
              onClick={() => setRefresh((value) => value + 1)}
            >
              Thử lại
            </button>
          </p>
        ) : (
          <p role="status">
            {client.network === 'testnet'
              ? 'Đang đọc số dư Sui Testnet…'
              : 'Chỉ hỗ trợ Sui Testnet.'}
          </p>
        )
      ) : (
        <p>Kết nối ví để xem số dư đầu vào, gas SUI và DEEP trả phí.</p>
      )}
      {current && (
        <button
          type="button"
          className="wallet-secondary-action"
          onClick={() => setRefresh((value) => value + 1)}
        >
          Làm mới số dư
        </button>
      )}
    </section>
  );
}
