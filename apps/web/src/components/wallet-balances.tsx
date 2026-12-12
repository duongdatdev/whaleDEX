'use client';
import {
  accountAssetDecimals,
  accountAssetSymbols,
  accountWalletSchema,
  type AccountAssetSymbol,
} from '@whaledex/shared';
import { testnetCoins } from '@mysten/deepbook-v3';
import { readAccountApi } from '../lib/account-read-client';
import Link from 'next/link';
import Image from 'next/image';

import { useEffect, useState } from 'react';
import { formatUnits } from '../lib/amounts';
import styles from '../app/assets/portfolio.module.css';
const ALLOWED_COINS = accountAssetSymbols.map((symbol) => ({
  symbol,
  type: testnetCoins[symbol]!.type,
  decimals: accountAssetDecimals[symbol],
}));
type CoinSymbol = AccountAssetSymbol;
type BalanceSnapshot = Partial<Record<CoinSymbol, { amount: string; updatedAt: number }>>;

const STALE_AFTER_MS = 30_000;

export function WalletBalances({
  owner,
  client,
  refreshVersion,
  assetsView = false,
  query = '',
}: {
  owner?: string;
  client?: {
    core: {
      getBalance(args: {
        owner: string;
        coinType: string;
      }): Promise<{ balance: { balance: string } }>;
    };
  };
  refreshVersion: number;
  assetsView?: boolean;
  query?: string;
}) {
  const [snapshot, setSnapshot] = useState<BalanceSnapshot>({});
  const [failedCoins, setFailedCoins] = useState<ReadonlySet<CoinSymbol>>(() => new Set());
  const [manualRefresh, setManualRefresh] = useState(0);
  const [completedRequest, setCompletedRequest] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const requestKey = `${refreshVersion}:${manualRefresh}`;
  const loading = completedRequest !== requestKey;
  const hasBalances = Object.keys(snapshot).length > 0;

  useEffect(() => {
    if (!owner || !client) return;
    let active = true;
    readAccountApi(owner + '/balances', accountWalletSchema)
      .then((data) => {
        if (
          data.owner !== owner ||
          data.balances.some(
            (row) =>
              ALLOWED_COINS.find((coin) => coin.symbol === row.symbol)?.type !== row.coinType,
          )
        )
          throw new Error('Account mismatch');
        return data;
      })
      .catch(() => undefined)
      .then((remote) =>
        Promise.allSettled(
          ALLOWED_COINS.map(async (coin) => {
            const row = remote?.balances.find((row) => row.symbol === coin.symbol);
            const result = row
              ? { balance: { balance: row.raw } }
              : await client.core.getBalance({ owner, coinType: coin.type });
            return {
              symbol: coin.symbol,
              amount: formatUnits(BigInt(result.balance.balance), coin.decimals),
            };
          }),
        ),
      )
      .then((results) => {
        if (!active) return;
        const updatedAt = Date.now();
        const nextFailures = new Set<CoinSymbol>();
        const nextSnapshot: BalanceSnapshot = {};
        results.forEach((result, index) => {
          const coin = ALLOWED_COINS[index];
          if (!coin) return;
          if (result.status === 'fulfilled') {
            nextSnapshot[result.value.symbol] = { amount: result.value.amount, updatedAt };
          } else {
            nextFailures.add(coin.symbol);
          }
        });
        setSnapshot((current) => ({ ...current, ...nextSnapshot }));
        setNow(updatedAt);
        setFailedCoins(nextFailures);
        setCompletedRequest(requestKey);
      });
    return () => {
      active = false;
    };
  }, [client, owner, refreshVersion, manualRefresh, requestKey]);

  useEffect(() => {
    if (!hasBalances) return;
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [hasBalances]);

  const failedSymbols = ALLOWED_COINS.filter((coin) => failedCoins.has(coin.symbol)).map(
    (coin) => coin.symbol,
  );

  if (assetsView) {
    const metadata = {
      SUI: ['Sui', 'SUI_DBUSDC', 'sui'],
      DBUSDC: ['DeepBook USDC', 'SUI_DBUSDC', 'usdc'],
      DEEP: ['DeepBook', 'DEEP_DBUSDC', 'deep'],
      DBUSDT: ['DeepBook USDT', 'DBUSDT_DBUSDC', 'usdt'],
      WAL: ['Walrus', 'WAL_DBUSDC', 'wal'],
      DBTC: ['DeepBook BTC', 'DBTC_DBUSDC', 'btc'],
    } as const;
    const visible = ALLOWED_COINS.filter((coin) =>
      `${coin.symbol} ${metadata[coin.symbol][0]}`
        .toLocaleLowerCase('vi')
        .includes(query.trim().toLocaleLowerCase('vi')),
    );

    return (
      <div className={styles.balanceTableWrap}>
        <div className={styles.assetTools}>
          {owner && (
            <button
              className={styles.refreshBalances}
              onClick={() => setManualRefresh((value) => value + 1)}
              disabled={loading}
            >
              {loading ? 'Đang cập nhật…' : 'Làm mới'}
            </button>
          )}
        </div>
        {failedSymbols.length > 0 && (
          <p className={styles.inlineError} role="alert">
            Không đọc được số dư {failedSymbols.join(', ')}. Hãy thử làm mới.
          </p>
        )}
        <div className={styles.tableScroll}>
          <table className={styles.assetTable}>
            <thead>
              <tr>
                <th scope="col">Tài sản</th>
                <th scope="col">Số dư</th>
                <th scope="col">
                  <span className={styles.srOnly}>Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((coin) => {
                const balance = snapshot[coin.symbol];
                const [name, market, color] = metadata[coin.symbol];
                const stale =
                  !!balance &&
                  (failedCoins.has(coin.symbol) || now - balance.updatedAt >= STALE_AFTER_MS);
                return (
                  <tr key={coin.symbol}>
                    <th scope="row">
                      <span className={`${styles.coinMark} ${styles[color]}`} aria-hidden="true">
                        {coin.symbol === 'SUI' ? (
                          <svg viewBox="0 0 24 24">
                            <path
                              d="M12 2C9.8 6.4 5.3 10.2 5.3 14.6A6.7 6.7 0 0 0 18.7 15C18.7 10.4 14.1 6.1 12 2Z"
                              fill="currentColor"
                            />
                            <path
                              d="M8.8 15.1c.1 1.7 1.3 2.7 2.9 3"
                              fill="none"
                              stroke="#07121c"
                              strokeWidth="1.3"
                              strokeLinecap="round"
                            />
                          </svg>
                        ) : coin.symbol === 'DBUSDC' ? (
                          '$'
                        ) : coin.symbol === 'DBUSDT' ? (
                          '₮'
                        ) : coin.symbol === 'DEEP' ? (
                          <span className={styles.deepMark}>
                            ▰<br />▰<br />▰
                          </span>
                        ) : coin.symbol === 'WAL' ? (
                          <span className={styles.walMark}>W</span>
                        ) : (
                          <Image src="/coins/btc.svg" width={22} height={22} alt="" />
                        )}
                      </span>
                      <span className={styles.assetIdentity}>
                        <strong>{coin.symbol}</strong>
                        <small>{name}</small>
                      </span>
                    </th>
                    <td className={styles.amount} aria-live="polite">
                      {!owner
                        ? `— ${coin.symbol}`
                        : balance
                          ? `${balance.amount} ${coin.symbol}`
                          : loading
                            ? 'Đang tải…'
                            : `— ${coin.symbol}`}
                      {balance && stale && <small className={styles.staleLabel}>Số dư cũ</small>}
                      {owner && (
                        <details className={styles.coinType}>
                          <summary>Coin type</summary>
                          <code>{coin.type}</code>
                        </details>
                      )}
                    </td>
                    <td className={styles.actions}>
                      <Link href={`/trade?market=${market}`}>
                        Giao dịch <span aria-hidden="true">↗</span>
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr>
                  <td colSpan={3} className={styles.noResults}>
                    Không tìm thấy token phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <section className="wallet-balances" aria-labelledby="wallet-balances-heading">
      <div className="row wallet-balances__heading">
        <div>
          <h3 id="wallet-balances-heading">Số dư ví Testnet</h3>
          <p>Dữ liệu on-chain Testnet · Không gồm tài sản trong BalanceManager</p>
        </div>
        <button
          className="wallet-secondary-action"
          onClick={() => setManualRefresh((value) => value + 1)}
          disabled={loading}
        >
          {loading ? 'Đang cập nhật…' : 'Làm mới số dư'}
        </button>
      </div>
      {failedSymbols.length > 0 && (
        <p className="wallet-error" role="alert">
          Không đọc được số dư {failedSymbols.join(', ')}. Giá trị cũ (nếu có) được giữ lại và đánh
          dấu; hãy thử làm mới.
        </p>
      )}
      <ul className="wallet-balance-list" aria-label="Số dư các coin được cho phép">
        {ALLOWED_COINS.map((coin) => {
          const balance = snapshot[coin.symbol];
          const age = balance
            ? Math.max(0, Math.floor((now - balance.updatedAt) / 1000))
            : undefined;
          const stale =
            !!balance && (failedCoins.has(coin.symbol) || (age ?? 0) * 1000 >= STALE_AFTER_MS);
          const amountText = balance
            ? `${balance.amount} ${coin.symbol}`
            : loading
              ? 'Đang tải…'
              : 'Không đọc được';
          const stateText = balance
            ? stale
              ? `Dữ liệu cũ · ${age} giây trước`
              : loading
                ? 'Đang làm mới…'
                : age === 0
                  ? 'Vừa cập nhật'
                  : `Cập nhật ${age} giây trước`
            : loading
              ? 'Đang tải số dư…'
              : 'Chưa có dữ liệu';

          return (
            <li
              className="wallet-balance-row"
              key={coin.symbol}
              data-state={stale ? 'stale' : undefined}
            >
              <div className="wallet-balance-row__coin">
                <strong>{coin.symbol}</strong>
                <code className="wallet-balance-row__type">{coin.type}</code>
              </div>
              <div className="wallet-balance-row__amount" aria-live="polite">
                <span className="mono">{amountText}</span>
                <small>{stateText}</small>
              </div>
            </li>
          );
        })}
      </ul>
      {!hasBalances && loading && (
        <p className="wallet-balance-loading" role="status" aria-live="polite">
          Đang tải số dư các tài sản Testnet được hỗ trợ…
        </p>
      )}
    </section>
  );
}
