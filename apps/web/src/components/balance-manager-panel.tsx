'use client';

import {
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import { accountAssetDecimals, accountAssetSymbols } from '@whaledex/shared';
import { testnetCoins } from '@mysten/deepbook-v3';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { formatUnits, parseUnits } from '../lib/amounts';
import { GAS_BUDGET } from '../lib/deepbook';
import {
  findOwnedBalanceManagers,
  prepareBalanceManagerDeposit,
  prepareBalanceManagerWithdrawal,
  readBalanceManagerPortfolio,
  type BalanceManagerCoinKey,
  type PreparedBalanceManagerOperation,
  type VerifiedBalanceManager,
} from '../lib/balance-manager';
import { LimitOrderPanel } from './limit-order-panel';
import { OpenOrdersPanel } from './open-orders-panel';

const COINS = accountAssetSymbols.map((key) => ({
  key,
  coin: { ...testnetCoins[key]!, symbol: key, decimals: accountAssetDecimals[key] },
})) satisfies ReadonlyArray<{
  key: BalanceManagerCoinKey;
  coin: { symbol: string; type: string; decimals: number };
}>;

const STORAGE_PREFIX = 'whaledex:testnet:last-balance-manager';
const TX_STATUSES = [
  'awaiting-signature',
  'submitted',
  'confirmed',
  'failed',
  'rejected',
  'unknown',
] as const;
type TxStatus = (typeof TX_STATUSES)[number];
type TxRecord = {
  owner: string;
  managerId: string;
  action: 'deposit' | 'withdraw';
  coinKey: BalanceManagerCoinKey;
  amount: string;
  digest: string;
  status: TxStatus;
};
type PortfolioView = {
  wallet: Record<BalanceManagerCoinKey, bigint>;
  manager: Awaited<ReturnType<typeof readBalanceManagerPortfolio>>;
};
type PortfolioResult = {
  key: string;
  value?: PortfolioView;
};

const STATUS_LABEL: Record<TxStatus, string> = {
  'awaiting-signature': 'Đang chờ bạn ký trong ví',
  submitted: 'Đã gửi, đang chờ xác nhận on-chain',
  confirmed: 'Giao dịch đã được xác nhận on-chain',
  failed: 'Giao dịch không thành công on-chain',
  rejected: 'Bạn đã từ chối ký; giao dịch chưa được gửi',
  unknown: 'Chưa xác định được kết quả. Hãy kiểm tra digest trước khi gửi giao dịch mới.',
};

function storageKey(owner: string) {
  return `${STORAGE_PREFIX}:${owner.toLowerCase()}`;
}

function restoreRecord(owner: string): TxRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey(owner)) ?? 'null');
    if (
      !value ||
      value.owner?.toLowerCase() !== owner.toLowerCase() ||
      !/^0x[0-9a-f]{64}$/i.test(value.managerId) ||
      !['deposit', 'withdraw'].includes(value.action) ||
      !accountAssetSymbols.includes(value.coinKey) ||
      typeof value.amount !== 'string' ||
      !/^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(value.digest) ||
      !TX_STATUSES.includes(value.status)
    ) {
      return null;
    }
    return {
      ...value,
      status: value.status === 'awaiting-signature' ? 'unknown' : value.status,
    } as TxRecord;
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

function isRejected(error: unknown) {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  return error.code === 4001 || error.code === 4001000;
}

function ConnectedBalanceManagerPanel({
  owner,
  client,
  onConfirmed,
  balanceRefreshVersion,
}: {
  owner: string;
  client: SuiGrpcClient;
  onConfirmed: () => void;
  balanceRefreshVersion: number;
}) {
  const kit = useDAppKit();
  const [managerResult, setManagerResult] = useState<{
    key: string;
    managers: VerifiedBalanceManager[];
  }>();
  const [managerSelection, setManagerSelection] = useState<{ owner: string; id: string }>();
  const [portfolioResult, setPortfolioResult] = useState<PortfolioResult>();
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState('');
  const [action, setAction] = useState<'deposit' | 'withdraw'>('deposit');
  const [coinKey, setCoinKey] = useState<BalanceManagerCoinKey>('SUI');
  const [amount, setAmount] = useState('');
  const [review, setReview] = useState<PreparedBalanceManagerOperation>();
  const [busy, setBusy] = useState(false);
  const [record, setRecord] = useState<TxRecord | null>(() => restoreRecord(owner));
  const [now, setNow] = useState(() => Date.now());
  const lock = useRef(false);
  const request = useRef(0);
  const managerRequestKey = `${owner.toLowerCase()}:${balanceRefreshVersion}:${refreshVersion}`;
  const managers = managerResult?.key === managerRequestKey ? managerResult.managers : [];
  const loadingManagers = managerResult?.key !== managerRequestKey;
  const selectedManagerId =
    managerSelection?.owner.toLowerCase() === owner.toLowerCase() &&
    managers.some((manager) => manager.id === managerSelection.id)
      ? managerSelection.id
      : (managers[0]?.id ?? '');
  const managerId = selectedManagerId;
  const portfolioRequestKey = `${owner.toLowerCase()}:${managerId}:${balanceRefreshVersion}:${refreshVersion}`;
  const portfolio =
    portfolioResult?.key === portfolioRequestKey ? portfolioResult.value : undefined;
  const loadingPortfolio = Boolean(managerId) && portfolioResult?.key !== portfolioRequestKey;
  const selectedManager = managers.find((manager) => manager.id === managerId);
  const coin = COINS.find((entry) => entry.key === coinKey)!;
  const unresolved = Boolean(
    record && ['awaiting-signature', 'submitted', 'unknown'].includes(record.status),
  );

  function saveRecord(next: TxRecord) {
    setRecord(next);
    try {
      window.localStorage.setItem(storageKey(owner), JSON.stringify(next));
    } catch {
      // Keep the digest visible for this session if browser storage is unavailable.
    }
  }

  useEffect(() => {
    let active = true;
    findOwnedBalanceManagers(client, owner)
      .then((found) => {
        if (!active) return;
        setManagerResult({ key: managerRequestKey, managers: found });
      })
      .catch(() => {
        if (active) {
          setManagerResult({ key: managerRequestKey, managers: [] });
          setError('Không thể xác minh BalanceManager của ví trên Testnet. Hãy thử tải lại.');
        }
      });
    return () => {
      active = false;
    };
  }, [client, owner, balanceRefreshVersion, refreshVersion, managerRequestKey]);

  useEffect(() => {
    if (!managerId) return;
    let active = true;
    const requestId = ++request.current;
    Promise.all([
      Promise.all(
        COINS.map(async ({ key, coin: walletCoin }) => {
          const result = await client.core.getBalance({ owner, coinType: walletCoin.type });
          return [key, BigInt(result.balance.balance)] as const;
        }),
      ),
      readBalanceManagerPortfolio(client, owner, managerId),
    ])
      .then(([walletEntries, manager]) => {
        if (!active || request.current !== requestId) return;
        setPortfolioResult({
          key: portfolioRequestKey,
          value: {
            wallet: Object.fromEntries(walletEntries) as Record<BalanceManagerCoinKey, bigint>,
            manager,
          },
        });
      })
      .catch(() => {
        if (active && request.current === requestId) {
          setPortfolioResult({ key: portfolioRequestKey });
          setError(
            'Không đọc được số dư ví hoặc tài khoản giao dịch. Dữ liệu cũ không dùng để nạp/rút.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [client, owner, managerId, balanceRefreshVersion, refreshVersion, portfolioRequestKey]);

  useEffect(() => {
    if (!portfolio) return;
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, [portfolio]);

  function invalidateReview() {
    setReview(undefined);
    setError('');
  }

  function setMaximum() {
    if (!portfolio) return;
    let maximum =
      action === 'deposit' ? portfolio.wallet[coinKey] : portfolio.manager.available[coinKey];
    if (action === 'deposit' && coinKey === 'SUI') {
      maximum = maximum > GAS_BUDGET ? maximum - GAS_BUDGET : 0n;
    }
    setAmount(formatUnits(maximum, coin.coin.decimals));
    invalidateReview();
  }

  async function prepareReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!portfolio || !selectedManager || !amount || busy || unresolved || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setReview(undefined);
    try {
      const rawAmount = parseUnits(amount, coin.coin.decimals);
      const prepared =
        action === 'deposit'
          ? await prepareBalanceManagerDeposit(
              client,
              owner,
              selectedManager.id,
              coinKey,
              rawAmount,
            )
          : await prepareBalanceManagerWithdrawal(
              client,
              owner,
              selectedManager.id,
              coinKey,
              rawAmount,
            );
      setReview(prepared);
    } catch (caught) {
      setError(
        caught instanceof Error && !/https?:/.test(caught.message)
          ? caught.message
          : 'Không thể mô phỏng giao dịch. Kiểm tra kết nối Testnet rồi thử lại.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function signReviewedTransaction() {
    if (!review || !selectedManager || busy || unresolved || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let pending: TxRecord = {
      owner,
      managerId: selectedManager.id,
      action: review.action,
      coinKey: review.coinKey,
      amount: review.amount.toString(),
      digest: review.digest,
      status: 'awaiting-signature',
    };
    saveRecord(pending);
    try {
      const active = kit.stores.$connection.get().account;
      if (
        !active ||
        active.address.toLowerCase() !== owner.toLowerCase() ||
        !active.chains.includes('sui:testnet') ||
        kit.stores.$currentNetwork.get() !== 'testnet' ||
        client.network !== 'testnet'
      ) {
        throw new Error('Ví hoặc mạng đã đổi. Chọn lại BalanceManager và mô phỏng giao dịch mới.');
      }
      const result = await kit.signAndExecuteTransaction({
        transaction: review.transaction,
        account: active,
        network: 'testnet',
      });
      const tx = result.Transaction ?? result.FailedTransaction;
      if (!tx) throw new Error('Ví không trả về trạng thái giao dịch.');
      pending = {
        ...pending,
        digest: tx.digest,
        status: result.FailedTransaction ? 'failed' : 'submitted',
      };
      saveRecord(pending);
      setReview(undefined);
      if (result.FailedTransaction) return;

      try {
        const confirmed = await client.core.waitForTransaction({
          digest: tx.digest,
          timeout: 20_000,
        });
        const outcome = confirmed.Transaction ?? confirmed.FailedTransaction;
        if (!outcome || outcome.digest !== tx.digest)
          throw new Error('Invalid transaction response');
        pending = { ...pending, status: confirmed.FailedTransaction ? 'failed' : 'confirmed' };
        saveRecord(pending);
        if (!confirmed.FailedTransaction) {
          onConfirmed();
          setRefreshVersion((version) => version + 1);
        }
      } catch {
        pending = { ...pending, status: 'unknown' };
        saveRecord(pending);
      }
    } catch (caught) {
      pending = { ...pending, status: isRejected(caught) ? 'rejected' : 'unknown' };
      saveRecord(pending);
      if (!isRejected(caught)) {
        setError(
          caught instanceof Error && !/https?:/.test(caught.message)
            ? caught.message
            : 'Chưa xác định được giao dịch. Hãy kiểm tra digest trước khi gửi lại.',
        );
      }
      setReview(undefined);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function checkTransaction() {
    if (!record || !['submitted', 'unknown'].includes(record.status) || busy) return;
    setBusy(true);
    try {
      const result = await client.core.waitForTransaction({
        digest: record.digest,
        timeout: 20_000,
      });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome || outcome.digest !== record.digest)
        throw new Error('Invalid transaction response');
      const next = {
        ...record,
        status: result.FailedTransaction ? 'failed' : 'confirmed',
      } as TxRecord;
      saveRecord(next);
      if (!result.FailedTransaction) {
        onConfirmed();
        setRefreshVersion((version) => version + 1);
      }
    } catch {
      saveRecord({ ...record, status: 'unknown' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="panel balance-manager-panel" aria-labelledby="balance-manager-heading">
        <div className="row balance-manager-panel__heading">
          <div>
            <p className="panel-kicker">Sui Testnet · DeepBookV3</p>
            <h2 id="balance-manager-heading">Tài khoản giao dịch</h2>
            <p className="balance-manager-panel__intro">
              Số dư ví và BalanceManager được đọc riêng; chỉ manager đã xác minh thuộc ví hiện tại
              mới được dùng.
            </p>
          </div>
          <button
            className="wallet-secondary-action"
            type="button"
            onClick={() => {
              invalidateReview();
              setRefreshVersion((version) => version + 1);
            }}
            disabled={loadingManagers || loadingPortfolio || busy}
          >
            {loadingManagers || loadingPortfolio ? 'Đang cập nhật…' : 'Làm mới tài khoản'}
          </button>
        </div>

        {error && (
          <p className="wallet-error" role="alert">
            {error}
          </p>
        )}
        {loadingManagers ? (
          <p role="status" aria-live="polite">
            Đang tìm BalanceManager đã xác minh cho ví này…
          </p>
        ) : managers.length === 0 ? (
          <div className="balance-manager-empty" role="status">
            <strong>Ví chưa có BalanceManager đã đăng ký.</strong>
            <p>
              Tài sản vẫn ở trong ví. Cần tạo và đăng ký BalanceManager thuộc địa chỉ này trên Sui
              Testnet trước khi nạp hoặc rút.
            </p>
          </div>
        ) : (
          <>
            <div className="balance-manager-selector">
              <label htmlFor="balance-manager-select">BalanceManager đã xác minh</label>
              <select
                id="balance-manager-select"
                value={managerId}
                disabled={busy || managers.length === 1}
                onChange={(event) => {
                  setManagerSelection({ owner, id: event.target.value });
                  setAmount('');
                  invalidateReview();
                }}
              >
                {managers.map((manager) => (
                  <option value={manager.id} key={manager.id}>
                    {manager.id}
                  </option>
                ))}
              </select>
            </div>

            <p className="mono balance-manager-owner">Chủ sở hữu đã xác minh: {owner}</p>

            {loadingPortfolio ? (
              <p role="status" aria-live="polite">
                Đang đọc số dư ví và DeepBook…
              </p>
            ) : portfolio ? (
              <>
                <div className="account-asset-grid" aria-label="Số dư theo tài sản">
                  {COINS.map(({ key, coin: asset }) => (
                    <article
                      className="account-asset-card"
                      key={key}
                      aria-labelledby={`asset-${key}`}
                    >
                      <h3 id={`asset-${key}`}>{asset.symbol}</h3>
                      <dl>
                        <div>
                          <dt>Trong ví</dt>
                          <dd className="mono">
                            {formatAmount(portfolio.wallet[key], asset.decimals)}
                          </dd>
                        </div>
                        <div>
                          <dt>Khả dụng</dt>
                          <dd className="mono">
                            {formatAmount(portfolio.manager.available[key], asset.decimals)}
                          </dd>
                        </div>
                        <div>
                          <dt>Đang khóa · pool SUI/DBUSDC (SUI, DBUSDC, DEEP)</dt>
                          <dd className="mono">
                            {portfolio.manager.locked[key] === undefined
                              ? '—'
                              : formatAmount(portfolio.manager.locked[key], asset.decimals)}
                          </dd>
                        </div>
                        <div>
                          <dt>Đã quyết toán · pool SUI/DBUSDC (SUI, DBUSDC, DEEP)</dt>
                          <dd className="mono">
                            {portfolio.manager.settled[key] === undefined
                              ? '—'
                              : formatAmount(portfolio.manager.settled[key], asset.decimals)}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p
                  className="balance-manager-freshness"
                  data-state={now - portfolio.manager.updatedAt >= 30_000 ? 'stale' : 'fresh'}
                >
                  {now - portfolio.manager.updatedAt >= 30_000
                    ? `Dữ liệu cũ · ${Math.floor((now - portfolio.manager.updatedAt) / 1000)} giây trước. Mô phỏng sẽ kiểm tra lại trước khi ký.`
                    : `Cập nhật ${Math.floor((now - portfolio.manager.updatedAt) / 1000)} giây trước · Số dư trên pool SUI/DBUSDC.`}
                </p>
              </>
            ) : null}

            {portfolio && (
              <form className="account-operation" onSubmit={prepareReview}>
                <div className="account-operation__heading">
                  <h3>Nạp hoặc rút tài sản</h3>
                  <p>Số lượng nhập theo đơn vị coin; SUI nạp luôn giữ lại 0,1 SUI làm gas.</p>
                </div>
                <div className="account-operation__fields">
                  <label>
                    Thao tác
                    <select
                      value={action}
                      disabled={busy}
                      onChange={(event) => {
                        setAction(event.target.value as 'deposit' | 'withdraw');
                        invalidateReview();
                      }}
                    >
                      <option value="deposit">Nạp vào tài khoản</option>
                      <option value="withdraw">Rút về ví</option>
                    </select>
                  </label>
                  <label>
                    Tài sản
                    <select
                      value={coinKey}
                      disabled={busy}
                      onChange={(event) => {
                        setCoinKey(event.target.value as BalanceManagerCoinKey);
                        setAmount('');
                        invalidateReview();
                      }}
                    >
                      {COINS.map(({ key, coin: asset }) => (
                        <option key={key} value={key}>
                          {asset.symbol}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="account-operation__amount">
                    Số lượng ({coin.coin.symbol})
                    <input
                      inputMode="decimal"
                      autoComplete="off"
                      value={amount}
                      disabled={busy}
                      onChange={(event) => {
                        setAmount(event.target.value);
                        invalidateReview();
                      }}
                      aria-describedby="account-amount-help"
                    />
                  </label>
                  <button
                    className="wallet-secondary-action"
                    type="button"
                    disabled={busy || unresolved}
                    onClick={setMaximum}
                  >
                    Tối đa
                  </button>
                  <button
                    type="submit"
                    disabled={busy || unresolved || !amount || loadingPortfolio}
                  >
                    {busy ? 'Đang xử lý…' : 'Xem lại giao dịch'}
                  </button>
                </div>
                <p id="account-amount-help" className="account-operation__help">
                  Ví: {formatAmount(portfolio.wallet[coinKey], coin.coin.decimals)}{' '}
                  {coin.coin.symbol} · Khả dụng:{' '}
                  {formatAmount(portfolio.manager.available[coinKey], coin.coin.decimals)}{' '}
                  {coin.coin.symbol}
                </p>
              </form>
            )}

            {review && (
              <section className="account-review" aria-labelledby="account-review-heading">
                <h3 id="account-review-heading">Xem lại trước khi ký</h3>
                <dl>
                  <div>
                    <dt>Thao tác</dt>
                    <dd>{review.action === 'deposit' ? 'Nạp vào tài khoản' : 'Rút về ví'}</dd>
                  </div>
                  <div>
                    <dt>Mạng</dt>
                    <dd>Sui Testnet · DeepBookV3</dd>
                  </div>
                  <div>
                    <dt>BalanceManager</dt>
                    <dd className="mono">{review.managerId}</dd>
                  </div>
                  <div>
                    <dt>Chủ sở hữu</dt>
                    <dd className="mono">{review.owner}</dd>
                  </div>
                  <div>
                    <dt>Tài sản và số lượng</dt>
                    <dd>
                      {formatAmount(review.amount, coin.coin.decimals)} {coin.coin.symbol}
                    </dd>
                  </div>
                  <div>
                    <dt>Đích nhận</dt>
                    <dd className="mono">
                      {review.action === 'withdraw' ? review.owner : review.managerId}
                    </dd>
                  </div>
                  <div>
                    <dt>Gas mô phỏng</dt>
                    <dd>
                      {formatAmount(review.gasEstimate, 9)} SUI · giới hạn{' '}
                      {formatAmount(GAS_BUDGET, 9)} SUI
                    </dd>
                  </div>
                </dl>
                <p>
                  Digest mô phỏng:{' '}
                  <code className="mono account-review__digest">{review.digest}</code>
                </p>
                <button
                  type="button"
                  disabled={busy || unresolved}
                  onClick={signReviewedTransaction}
                >
                  Xác nhận và ký trong ví
                </button>
                <button
                  className="wallet-secondary-action"
                  type="button"
                  disabled={busy}
                  onClick={invalidateReview}
                >
                  Hủy xem lại
                </button>
              </section>
            )}

            {record && (
              <section
                className="account-tx-status"
                aria-labelledby="account-tx-heading"
                aria-live="polite"
                data-state={record.status}
              >
                <h3 id="account-tx-heading">Giao dịch tài khoản gần nhất</h3>
                <p>{STATUS_LABEL[record.status]}</p>
                <p>
                  {record.action === 'deposit' ? 'Nạp' : 'Rút'} {record.coinKey} · {record.amount}{' '}
                  đơn vị cơ sở
                </p>
                <p className="mono">Manager: {record.managerId}</p>
                {record.status !== 'rejected' && (
                  <a
                    className="mono account-review__digest"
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
                    disabled={busy}
                    onClick={checkTransaction}
                  >
                    {busy ? 'Đang kiểm tra…' : 'Kiểm tra digest'}
                  </button>
                )}
              </section>
            )}
          </>
        )}
      </section>
      {selectedManager && (
        <>
          <LimitOrderPanel
            key={`limit:${selectedManager.id}`}
            client={client}
            owner={owner}
            managerId={selectedManager.id}
            onConfirmed={onConfirmed}
          />
          <OpenOrdersPanel
            key={selectedManager.id}
            client={client}
            owner={owner}
            managerId={selectedManager.id}
            balanceRefreshVersion={balanceRefreshVersion}
            onConfirmed={onConfirmed}
          />
        </>
      )}
    </>
  );
}

export function BalanceManagerPanel({
  onConfirmed,
  balanceRefreshVersion = 0,
}: {
  onConfirmed: () => void;
  balanceRefreshVersion?: number;
}) {
  const account = useCurrentAccount();
  const client = useCurrentClient();
  const network = useCurrentNetwork();
  const supported =
    !!account?.chains.includes('sui:testnet') &&
    network === 'testnet' &&
    client.network === 'testnet';

  if (!account) {
    return (
      <section className="panel balance-manager-panel" aria-labelledby="balance-manager-heading">
        <p className="panel-kicker">Sui Testnet · DeepBookV3</p>
        <h2 id="balance-manager-heading">Tài khoản giao dịch</h2>
        <p>Kết nối ví Sui Testnet để xem BalanceManager, số dư khả dụng và tài sản đang khóa.</p>
      </section>
    );
  }

  if (!supported) {
    return (
      <section className="panel balance-manager-panel" aria-labelledby="balance-manager-heading">
        <p className="panel-kicker">Sui Testnet · DeepBookV3</p>
        <h2 id="balance-manager-heading">Tài khoản giao dịch</h2>
        <p className="wallet-error" role="alert">
          Ví hoặc mạng hiện tại chưa ở Sui Testnet. Chuyển ví sang Testnet để xem tài khoản.
        </p>
      </section>
    );
  }

  return (
    <ConnectedBalanceManagerPanel
      key={`${network}:${account.address.toLowerCase()}`}
      owner={account.address}
      client={client}
      onConfirmed={onConfirmed}
      balanceRefreshVersion={balanceRefreshVersion}
    />
  );
}
