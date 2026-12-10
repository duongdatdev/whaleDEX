'use client';

import {
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import { accountAssetDecimals, accountAssetSymbols } from '@whaledex/shared';
import type { Transaction } from '@mysten/sui/transactions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatUnits, parseUnits } from '../lib/amounts';
import {
  prepareBalanceManagerDeposit,
  prepareBalanceManagerWithdrawal,
  readBalanceManagerPortfolio,
  type BalanceManagerCoinKey,
  type PreparedBalanceManagerOperation,
} from '../lib/balance-manager';
import {
  prepareSubaccountCreation,
  prepareSubaccountRegistration,
  prepareSubaccountTransfer,
  listSubaccounts,
  resolveCreatedSubaccount,
  type PreparedSubaccountTransfer,
  type Subaccount,
} from '../lib/subaccounts';
import styles from './subaccounts-panel.module.css';
import { dAppKit } from '../lib/dapp-kit';

const COINS = accountAssetSymbols.map((key) => ({
  key,
  label: key,
  decimals: accountAssetDecimals[key],
})) satisfies ReadonlyArray<{ key: BalanceManagerCoinKey; label: string; decimals: number }>;
type Operation = 'deposit' | 'withdraw' | 'transfer';
type PreparedOperation = PreparedBalanceManagerOperation | PreparedSubaccountTransfer;
type Review = {
  prepared: PreparedOperation;
  operation: Operation;
  destinationId?: string;
};
type ManagerBalance = Awaited<ReturnType<typeof readBalanceManagerPortfolio>>;

export function SubaccountsPanel() {
  const account = useCurrentAccount({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  return <SubaccountsSession key={`${network}:${account?.address ?? 'disconnected'}`} />;
}

function SubaccountsSession() {
  const account = useCurrentAccount({ dAppKit });
  const client = useCurrentClient({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  const kit = useDAppKit(dAppKit);
  const [managers, setManagers] = useState<Subaccount[]>([]);
  const [balances, setBalances] = useState<Record<string, ManagerBalance>>({});
  const [sourceId, setSourceId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [operation, setOperation] = useState<Operation>('deposit');
  const [coinKey, setCoinKey] = useState<BalanceManagerCoinKey>('SUI');
  const [amount, setAmount] = useState('');
  const [review, setReview] = useState<Review>();
  const [createReview, setCreateReview] = useState(false);
  const [pendingCreateDigest, setPendingCreateDigest] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const requestVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    if (!account || network !== 'testnet' || client.network !== 'testnet') {
      setManagers([]);
      setBalances({});
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const owned = await listSubaccounts(client, account.address);
      const snapshots = await Promise.all(
        owned.map((manager) => readBalanceManagerPortfolio(client, account.address, manager.id)),
      );
      if (version !== requestVersion.current) return;
      setManagers(owned);
      setBalances(Object.fromEntries(snapshots.map((snapshot) => [snapshot.managerId, snapshot])));
      setSourceId(owned[0]?.id ?? '');
      setDestinationId(owned[1]?.id ?? '');
    } catch (caught) {
      if (version === requestVersion.current)
        setError(
          caught instanceof Error ? caught.message : 'Không đọc được BalanceManager của ví.',
        );
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [account, client, network]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void refresh();
    });
    return () => {
      active = false;
      requestVersion.current += 1;
    };
  }, [refresh]);

  const coin = COINS.find((item) => item.key === coinKey)!;

  async function execute(transaction: Transaction) {
    if (!account) throw new Error('Kết nối ví trước khi tiếp tục.');
    const active = kit.stores.$connection.get().account;
    if (
      !active ||
      active.address !== account.address ||
      !active.chains.includes('sui:testnet') ||
      kit.stores.$currentNetwork.get() !== 'testnet'
    ) {
      throw new Error('Ví hoặc mạng đã đổi. Kết nối ví Sui Testnet rồi thử lại.');
    }
    const result = await kit.signAndExecuteTransaction({
      transaction,
      account: active,
      network: 'testnet',
    });
    const submitted = result.Transaction ?? result.FailedTransaction;
    if (!submitted) throw new Error('Ví chưa trả về trạng thái giao dịch.');
    if (result.FailedTransaction) throw new Error('Giao dịch thất bại on-chain.');
    let confirmed;
    try {
      confirmed = await client.core.waitForTransaction({
        digest: submitted.digest,
        timeout: 20_000,
      });
    } catch {
      setStatus(
        `Đã gửi giao dịch nhưng chưa xác nhận. Digest: ${submitted.digest}. Không gửi lại giao dịch này.`,
      );
      return { digest: submitted.digest, confirmed: false };
    }
    if (confirmed.FailedTransaction) throw new Error('Giao dịch thất bại on-chain.');
    return { digest: submitted.digest, confirmed: true };
  }

  async function createManager() {
    if (!account || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const creation = await prepareSubaccountCreation(client, account.address);
      const created = await execute(creation);
      if (!created.confirmed) {
        setPendingCreateDigest(created.digest);
        setCreateReview(false);
        return;
      }
      const executed = await client.core.getTransaction({
        digest: created.digest,
        include: { effects: true, objectTypes: true },
      });
      const managerId = await resolveCreatedSubaccount(client, executed);
      setPendingCreateDigest(created.digest);
      const registration = await prepareSubaccountRegistration(client, account.address, managerId);
      const registered = await execute(registration);
      setCreateReview(false);
      if (!registered.confirmed) return;
      setPendingCreateDigest('');
      setStatus(
        `Đã tạo và đăng ký BalanceManager ${managerId}. Mã giao dịch đăng ký: ${registered.digest}`,
      );
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tạo được tài khoản phụ.');
    } finally {
      setBusy(false);
    }
  }

  async function resumeRegistration() {
    if (!account || !pendingCreateDigest || busy) return;
    setBusy(true);
    setError('');
    try {
      const executed = await client.core.getTransaction({
        digest: pendingCreateDigest,
        include: { effects: true, objectTypes: true },
      });
      const managerId = await resolveCreatedSubaccount(client, executed);
      const registration = await prepareSubaccountRegistration(client, account.address, managerId);
      const registered = await execute(registration);
      if (!registered.confirmed) return;
      setPendingCreateDigest('');
      setStatus(`Đã đăng ký BalanceManager ${managerId}. Digest: ${registered.digest}`);
      setPendingCreateDigest('');
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Chưa thể hoàn tất đăng ký. Giao dịch tạo đã được lưu để thử lại.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function prepare() {
    if (!account || busy || !sourceId) return;
    setError('');
    setStatus('');
    try {
      const rawAmount = parseUnits(amount, coin.decimals);
      if (operation === 'transfer') {
        if (!destinationId || sourceId === destinationId)
          throw new Error('Chọn tài khoản đích khác tài khoản nguồn.');
        const prepared = await prepareSubaccountTransfer(
          client,
          account.address,
          sourceId,
          destinationId,
          coinKey,
          rawAmount,
        );
        setReview({ prepared, operation, destinationId });
      } else {
        const prepared =
          operation === 'deposit'
            ? await prepareBalanceManagerDeposit(
                client,
                account.address,
                sourceId,
                coinKey,
                rawAmount,
              )
            : await prepareBalanceManagerWithdrawal(
                client,
                account.address,
                sourceId,
                coinKey,
                rawAmount,
              );
        setReview({ prepared, operation });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không chuẩn bị được giao dịch.');
    }
  }

  async function confirm() {
    if (!review || !account || busy) return;
    setBusy(true);
    setError('');
    try {
      setReview(undefined);
      const outcome = await execute(review.prepared.transaction);
      if (!outcome.confirmed) return;
      setStatus(
        `Đã xác nhận ${review.operation === 'deposit' ? 'nạp' : review.operation === 'withdraw' ? 'rút' : 'chuyển'} ${formatUnits(review.prepared.amount, coin.decimals)} ${coin.label}. Digest: ${outcome.digest}`,
      );
      setAmount('');
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không xác nhận được giao dịch.');
    } finally {
      setBusy(false);
    }
  }

  if (!account)
    return (
      <section className={styles.root}>
        <h2>Tài khoản phụ</h2>
        <p>Kết nối ví Sui để đọc các BalanceManager thuộc ví.</p>
      </section>
    );
  if (network !== 'testnet' || client.network !== 'testnet')
    return (
      <section className={styles.root}>
        <h2>Tài khoản phụ</h2>
        <p>Chuyển ví sang Sui Testnet để quản lý tài khoản DeepBook.</p>
      </section>
    );

  return (
    <section className={styles.root} aria-labelledby="subaccounts-title">
      <header className={styles.header}>
        <div>
          <h2 id="subaccounts-title">Tài khoản phụ DeepBook</h2>
          <p>Mỗi tài khoản là một BalanceManager riêng do ví hiện tại kiểm soát.</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" onClick={() => void refresh()} disabled={loading || busy}>
            Tải lại
          </button>
          <button type="button" onClick={() => setCreateReview(true)} disabled={busy}>
            Tạo tài khoản
          </button>
        </div>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {pendingCreateDigest && (
        <aside className={styles.review} aria-label="Tạo BalanceManager đang chờ">
          <h3>Hoàn tất tài khoản đang tạo</h3>
          <p>
            Giao dịch tạo đã được gửi. Mở lại kết quả bằng digest rồi đăng ký BalanceManager, không
            tạo thêm giao dịch mới.
          </p>
          <code>{pendingCreateDigest}</code>
          <button type="button" onClick={() => void resumeRegistration()} disabled={busy}>
            Tiếp tục đăng ký
          </button>
        </aside>
      )}
      {loading ? (
        <p role="status">Đang xác minh BalanceManager và số dư on-chain…</p>
      ) : managers.length === 0 ? (
        <div className={styles.empty}>
          <p>Ví này chưa có BalanceManager đã đăng ký.</p>
          <button type="button" onClick={() => setCreateReview(true)} disabled={busy}>
            Tạo BalanceManager đầu tiên
          </button>
        </div>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table>
              <caption>Số dư khả dụng trên các BalanceManager đã xác minh</caption>
              <thead>
                <tr>
                  <th scope="col">Tài khoản</th>
                  {COINS.map((item) => (
                    <th scope="col" key={item.key}>
                      {item.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {managers.map((manager, index) => (
                  <tr key={manager.id}>
                    <th scope="row">
                      <strong>Tài khoản {index + 1}</strong>
                      <code>{manager.id}</code>
                    </th>
                    {COINS.map((item) => (
                      <td key={item.key}>
                        {balances[manager.id]
                          ? formatUnits(balances[manager.id]!.available[item.key], item.decimals)
                          : '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={styles.workspace}>
            <div className={styles.controls}>
              <label htmlFor="subaccount-operation">Thao tác</label>
              <select
                id="subaccount-operation"
                value={operation}
                onChange={(event) => {
                  setOperation(event.target.value as Operation);
                  setReview(undefined);
                }}
              >
                <option value="deposit">Nạp từ ví</option>
                <option value="withdraw">Rút về ví</option>
                <option value="transfer" disabled={managers.length < 2}>
                  Chuyển giữa tài khoản
                </option>
              </select>
              <label htmlFor="subaccount-source">Tài khoản nguồn</label>
              <select
                id="subaccount-source"
                value={sourceId}
                onChange={(event) => {
                  setSourceId(event.target.value);
                  setReview(undefined);
                }}
              >
                {managers.map((manager, index) => (
                  <option key={manager.id} value={manager.id}>
                    Tài khoản {index + 1} · {manager.id.slice(0, 8)}
                  </option>
                ))}
              </select>
              {operation === 'transfer' && (
                <>
                  <label htmlFor="subaccount-destination">Tài khoản nhận</label>
                  <select
                    id="subaccount-destination"
                    value={destinationId}
                    onChange={(event) => {
                      setDestinationId(event.target.value);
                      setReview(undefined);
                    }}
                  >
                    {managers
                      .filter((manager) => manager.id !== sourceId)
                      .map((manager) => (
                        <option key={manager.id} value={manager.id}>
                          Tài khoản {managers.findIndex((item) => item.id === manager.id) + 1} ·{' '}
                          {manager.id.slice(0, 8)}
                        </option>
                      ))}
                  </select>
                </>
              )}
              <label htmlFor="subaccount-coin">Tài sản</label>
              <select
                id="subaccount-coin"
                value={coinKey}
                onChange={(event) => {
                  setCoinKey(event.target.value as BalanceManagerCoinKey);
                  setReview(undefined);
                }}
              >
                {COINS.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
              <label htmlFor="subaccount-amount">Số lượng {coin.label}</label>
              <input
                id="subaccount-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setReview(undefined);
                }}
                placeholder="0"
              />
              <button type="button" onClick={() => void prepare()} disabled={busy || !amount}>
                Mô phỏng giao dịch
              </button>
              <p>
                {operation === 'deposit'
                  ? 'Nạp token từ số dư ví vào BalanceManager.'
                  : operation === 'withdraw'
                    ? 'Rút token khả dụng về ví. Lệnh mở có thể giữ tài sản.'
                    : 'Chuyển token trực tiếp giữa hai BalanceManager trong một giao dịch.'}
              </p>
            </div>
            {review && (
              <aside className={styles.review} aria-label="Xem lại giao dịch">
                <h3>Xem lại trước khi ký</h3>
                <dl>
                  <div>
                    <dt>Thao tác</dt>
                    <dd>
                      {review.operation === 'deposit'
                        ? 'Nạp'
                        : review.operation === 'withdraw'
                          ? 'Rút'
                          : 'Chuyển'}
                    </dd>
                  </div>
                  <div>
                    <dt>Số lượng</dt>
                    <dd>
                      {formatUnits(review.prepared.amount, coin.decimals)} {coin.label}
                    </dd>
                  </div>
                  <div>
                    <dt>Phí ước tính</dt>
                    <dd>{formatUnits(review.prepared.gasEstimate, 9)} SUI</dd>
                  </div>
                  <div>
                    <dt>Digest mô phỏng</dt>
                    <dd>
                      <code>{review.prepared.digest}</code>
                    </dd>
                  </div>
                </dl>
                <button type="button" onClick={() => void confirm()} disabled={busy}>
                  Ký và gửi giao dịch
                </button>
                <button
                  type="button"
                  className={styles.cancel}
                  onClick={() => setReview(undefined)}
                  disabled={busy}
                >
                  Hủy
                </button>
              </aside>
            )}
          </div>
        </>
      )}
      {createReview && (
        <aside className={styles.review} aria-label="Xem lại tạo tài khoản">
          <h3>Xem lại tạo tài khoản</h3>
          <p>
            Tạo một BalanceManager trống trên Sui Testnet rồi đăng ký vào danh sách của ví. Ví sẽ
            yêu cầu ký hai giao dịch liên tiếp.
          </p>
          <p>Đối tượng được quản lý bởi địa chỉ ví hiện tại. Cần một ít SUI cho phí mạng.</p>
          <button type="button" onClick={() => void createManager()} disabled={busy}>
            Tạo và ký giao dịch
          </button>
          <button
            type="button"
            className={styles.cancel}
            onClick={() => setCreateReview(false)}
            disabled={busy}
          >
            Hủy
          </button>
        </aside>
      )}
      {status && (
        <p role="status" className={styles.status}>
          {status}
        </p>
      )}
    </section>
  );
}
