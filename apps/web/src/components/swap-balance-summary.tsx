'use client';
import { accountWalletSchema } from '@whaledex/shared';
import { readAccountApi } from '../lib/account-read-client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { formatUnits, parseUnits } from '../lib/amounts';
import { GAS_BUDGET, MARKET, type Side, type SwapQuote } from '../lib/deepbook';
import styles from './swap-balance-summary.module.css';

type WalletBalances = {
  SUI: bigint;
  DBUSDC: bigint;
  DEEP: bigint;
};
type BalanceSnapshot = {
  owner: string;
  network: string;
  requestKey: string;
  balances?: WalletBalances;
  error: boolean;
};

export function SwapBalanceSummary({
  client,
  owner,
  side,
  amount,
  refreshVersion,
  review,
}: {
  client: SuiGrpcClient;
  owner?: string;
  side: Side;
  amount: string;
  refreshVersion: number;
  review?: { quote: SwapQuote };
}) {
  const [snapshot, setSnapshot] = useState<BalanceSnapshot>();
  const [refresh, setRefresh] = useState(0);
  const inputCoin = side === 'buy' ? MARKET.quote : MARKET.base;
  const requestKey = `${refresh}:${refreshVersion}`;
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
    readAccountApi(owner + '/balances', accountWalletSchema)
      .then((data) => {
        if (
          data.owner !== owner ||
          data.balances.some(
            (row) =>
              [MARKET.base, MARKET.quote, MARKET.fee].find((coin) => coin.symbol === row.symbol)
                ?.type !== row.coinType,
          )
        )
          throw new Error('Account mismatch');
        return [MARKET.base, MARKET.quote, MARKET.fee].map((coin) => ({
          balance: { balance: data.balances.find((row) => row.symbol === coin.symbol)!.raw },
        })) as [
          { balance: { balance: string } },
          { balance: { balance: string } },
          { balance: { balance: string } },
        ];
      })
      .catch(() =>
        Promise.all([
          client.core.getBalance({ owner }),
          client.core.getBalance({ owner, coinType: MARKET.quote.type }),
          client.core.getBalance({ owner, coinType: MARKET.fee.type }),
        ]),
      )
      .then(([sui, dbusdc, deep]) => {
        if (active) {
          setSnapshot({
            owner,
            network: client.network,
            requestKey,
            error: false,
            balances: {
              SUI: BigInt(sui.balance.balance),
              DBUSDC: BigInt(dbusdc.balance.balance),
              DEEP: BigInt(deep.balance.balance),
            },
          });
        }
      })
      .catch(() => {
        if (active) setSnapshot({ owner, network: client.network, requestKey, error: true });
      });
    return () => {
      active = false;
    };
  }, [client, owner, requestKey]);

  const inputBalance = current?.[inputCoin.symbol];
  const reviewed = review?.quote.owner === owner ? review : undefined;
  let amountIn = 0n;
  try {
    if (amount) amountIn = parseUnits(amount, inputCoin.decimals);
  } catch {
    amountIn = 0n;
  }
  const inputRequired = reviewed?.quote.amount ?? amountIn;
  const inputGap = inputBalance !== undefined && !!inputRequired && inputRequired > inputBalance;
  const gasGap =
    current !== undefined &&
    current.SUI < GAS_BUDGET + (side === 'sell' ? (reviewed?.quote.amount ?? amountIn) : 0n);
  const deepGap = reviewed && current && reviewed.quote.deepFee > current.DEEP;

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
                SUI khả dụng cho input và gas: {formatUnits(current.SUI, MARKET.base.decimals)}
              </span>
              <span>Gas dự phòng: {formatUnits(GAS_BUDGET, MARKET.base.decimals)} SUI</span>
              <span>Phí DEEP: {formatUnits(current.DEEP, MARKET.fee.decimals)}</span>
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
            {current.DEEP === 0n && !reviewed && (
              <p role="status">
                Số dư DEEP đang bằng 0.{' '}
                <Link href="/help#get-testnet-tokens">Xem cách yêu cầu DEEP Testnet.</Link>
              </p>
            )}
            {deepGap && (
              <p role="alert">
                Thiếu DEEP để trả phí giao dịch.{' '}
                <Link href="/help#get-testnet-tokens">Xem cách nhận DEEP.</Link>
              </p>
            )}
            <p className={styles.links}>
              <Link href="/help#get-testnet-tokens">Cách nhận SUI, DBUSDC và DEEP</Link>
            </p>
          </>
        ) : error ? (
          <p role="alert">
            Không đọc được số dư ví.{' '}
            <button type="button" onClick={() => setRefresh((value) => value + 1)}>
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
        <button type="button" onClick={() => setRefresh((value) => value + 1)}>
          Làm mới số dư
        </button>
      )}
    </section>
  );
}
