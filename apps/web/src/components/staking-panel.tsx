'use client';

import {
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatUnits, parseUnits } from '../lib/amounts';
import { MARKET } from '../lib/deepbook';
import {
  prepareSuiStake,
  prepareSuiStakeWithdrawal,
  readSuiStakePositions,
  readSuiValidators,
  type PreparedStakeOperation,
  type SuiStakePosition,
  type SuiValidator,
} from '../lib/staking';
import styles from './staking-panel.module.css';
import { dAppKit } from '../lib/dapp-kit';
import {
  isFinalTransactionStatus,
  readTransactionHistory,
  writeTransactionHistory,
  type TransactionHistoryRecord,
  type TransactionStatus,
} from '../lib/transaction-history';

const formatSui = (amount: bigint) => formatUnits(amount, 9);
const STAKING_ACTION = 'staking:';
const PENDING_STAKING_PREFIX = 'whaledex:testnet:staking:pending:';
function timestamp() {
  return Date.now();
}
type StakingRecord = {
  network: string;
  scope?: string;
  owner: string;
  digest?: string;
  action: string;
  status: TransactionStatus;
  updatedAt: number;
  [key: string]: unknown;
};

function readStakingHistory(owner: string) {
  try {
    const result: StakingRecord[] = readTransactionHistory(window.localStorage)
      .filter(
        (item) =>
          item.scope === 'staking' &&
          item.owner.toLowerCase() === owner.toLowerCase() &&
          item.action?.startsWith(STAKING_ACTION),
      )
      .map((item) => ({ ...item, action: item.action! }));
    const pendingKey = `${PENDING_STAKING_PREFIX}${owner.toLowerCase()}`;
    const raw = JSON.parse(
      window.localStorage.getItem(pendingKey) ?? 'null',
    ) as StakingRecord | null;
    if (
      raw &&
      typeof raw.owner === 'string' &&
      raw.owner.toLowerCase() === owner.toLowerCase() &&
      raw.network === 'testnet' &&
      typeof raw.action === 'string' &&
      raw.action.startsWith(STAKING_ACTION) &&
      (raw.digest === undefined || /^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(raw.digest)) &&
      typeof raw.updatedAt === 'number' &&
      [
        'awaiting-signature',
        'submitted',
        'confirmed',
        'failed',
        'rejected',
        'unknown',
        'superseded',
      ].includes(raw.status)
    ) {
      const index = result.findIndex((item) => item.digest === raw.digest && !raw.digest);
      if (index >= 0) result[index] = raw;
      else result.push(raw);
    }
    return result.sort((a, b) => a.updatedAt - b.updatedAt);
  } catch {
    return [];
  }
}

export function StakingPanel() {
  const account = useCurrentAccount({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  return <StakingPanelSession key={`${network}:${account?.address ?? 'disconnected'}`} />;
}

function StakingPanelSession() {
  const account = useCurrentAccount({ dAppKit });
  const client = useCurrentClient({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  const kit = useDAppKit(dAppKit);
  const [validators, setValidators] = useState<SuiValidator[]>([]);
  const [positions, setPositions] = useState<SuiStakePosition[]>([]);
  const [balance, setBalance] = useState<bigint>();
  const [selected, setSelected] = useState('');
  const [amount, setAmount] = useState('');
  const [withdrawId, setWithdrawId] = useState('');
  const [review, setReview] = useState<PreparedStakeOperation>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [history, setHistory] = useState<StakingRecord[]>(() =>
    account ? readStakingHistory(account.address) : [],
  );
  const [storageAvailable, setStorageAvailable] = useState(true);
  const requestVersion = useRef(0);
  const unresolved = history.some((item) =>
    ['awaiting-signature', 'submitted', 'unknown'].includes(item.status),
  );

  function saveTransaction(candidate: StakingRecord) {
    if (!candidate.digest) {
      try {
        window.localStorage.setItem(
          `${PENDING_STAKING_PREFIX}${candidate.owner.toLowerCase()}`,
          JSON.stringify({ ...candidate, updatedAt: timestamp() }),
        );
      } catch {
        setStorageAvailable(false);
      }
      setHistory((current) => {
        const found = current.findIndex((item) => !item.digest && item.owner === candidate.owner);
        if (found < 0) return [...current, candidate];
        const next = [...current];
        next[found] = candidate;
        return next;
      });
      return;
    }
    try {
      const records = readTransactionHistory(window.localStorage);
      const withDigest = { ...candidate, digest: candidate.digest } as TransactionHistoryRecord;
      const merged = writeTransactionHistory(window.localStorage, records, {
        ...withDigest,
        updatedAt: timestamp(),
      });
      setHistory(
        merged
          .filter(
            (item) =>
              item.owner.toLowerCase() === candidate.owner.toLowerCase() &&
              item.scope === 'staking' &&
              item.action?.startsWith(STAKING_ACTION),
          )
          .map((item) => ({ ...item, action: item.action! })),
      );
    } catch {
      setStorageAvailable(false);
      setHistory((current) => {
        const index = current.findIndex((item) => item.digest === candidate.digest);
        if (index < 0) return [...current, candidate];
        const next = [...current];
        next[index] = candidate;
        return next;
      });
    }
  }

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== null && !event.key.startsWith('whaledex:transaction:v2:')) return;
      if (account) setHistory(readStakingHistory(account.address));
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [account]);

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    if (!account || network !== 'testnet' || client.network !== 'testnet') {
      setValidators([]);
      setPositions([]);
      setBalance(undefined);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [nextValidators, nextPositions, nextBalance] = await Promise.all([
        readSuiValidators(client),
        readSuiStakePositions(client, account.address),
        client.getBalance({ owner: account.address, coinType: MARKET.base.type }),
      ]);
      if (version !== requestVersion.current) return;
      setValidators(nextValidators);
      setPositions(nextPositions.positions);
      setBalance(BigInt(nextBalance.balance.balance));
      setSelected((current) =>
        nextValidators.some((validator) => validator.address === current)
          ? current
          : (nextValidators[0]?.address ?? ''),
      );
      setWithdrawId((current) =>
        nextPositions.positions.some((position) => position.id === current)
          ? current
          : (nextPositions.positions[0]?.id ?? ''),
      );
    } catch (caught) {
      if (version === requestVersion.current)
        setError(
          caught instanceof Error ? caught.message : 'Không tải được dữ liệu staking Testnet.',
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

  const selectedValidator = useMemo(
    () => validators.find((validator) => validator.address === selected),
    [selected, validators],
  );
  const selectedPosition = positions.find((position) => position.id === withdrawId);
  const totalPrincipal = positions.reduce((sum, position) => sum + position.principal, 0n);

  async function prepare(action: 'stake' | 'withdraw') {
    if (!account || (action === 'stake' && !selectedValidator) || busy || unresolved) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (action === 'stake' && !selectedValidator)
        throw new Error('Chọn validator trước khi stake.');
      const prepared =
        action === 'stake'
          ? await prepareSuiStake(
              client,
              account.address,
              selectedValidator!.address,
              parseUnits(amount, 9),
            )
          : selectedPosition
            ? await prepareSuiStakeWithdrawal(client, account.address, selectedPosition.id)
            : null;
      if (!prepared) throw new Error('Chọn vị thế staking cần rút.');
      setReview(prepared);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không chuẩn bị được thao tác staking.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!account || !review || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    const prepared = review;
    setReview(undefined);
    let tracked: StakingRecord | undefined;
    try {
      const active = kit.stores.$connection.get().account;
      if (
        !active ||
        active.address !== account.address ||
        !active.chains.includes('sui:testnet') ||
        kit.stores.$currentNetwork.get() !== 'testnet'
      ) {
        throw new Error('Ví hoặc mạng đã đổi. Kết nối ví Sui Testnet rồi thử lại.');
      }
      const pending = readStakingHistory(account.address).find((item) =>
        ['awaiting-signature', 'submitted', 'unknown'].includes(item.status),
      );
      if (pending)
        throw new Error('Có giao dịch staking chưa rõ kết quả. Kiểm tra trước khi tiếp tục.');
      let transactionDigest: string | undefined;
      try {
        transactionDigest = await prepared.transaction.getDigest();
      } catch {
        // Preserve an awaiting record even when the SDK cannot calculate a local digest.
      }
      tracked = {
        network: 'testnet',
        scope: 'staking',
        owner: account.address,
        digest: transactionDigest,
        action: `${STAKING_ACTION}${prepared.action}`,
        status: 'awaiting-signature',
        updatedAt: timestamp(),
        amount: prepared.amount.toString(),
        stakeId: prepared.stakeId,
      };
      saveTransaction(tracked);
      const result = await kit.signAndExecuteTransaction({
        transaction: prepared.transaction,
        account: active,
        network: 'testnet',
      });
      const submitted = result.Transaction ?? result.FailedTransaction;
      if (!submitted) throw new Error('Ví chưa trả về trạng thái giao dịch.');
      if (!transactionDigest || transactionDigest !== submitted.digest) {
        saveTransaction({
          ...tracked,
          status: 'superseded',
          action: `${tracked.action} · Digest ban đầu`,
        });
      }
      tracked = { ...tracked, digest: submitted.digest, status: 'submitted' };
      saveTransaction(tracked);
      if (result.FailedTransaction) {
        saveTransaction({ ...tracked, status: 'failed' });
        throw new Error('Giao dịch staking bị từ chối on-chain.');
      }
      const action = prepared.action;
      setStatus(
        `Đã gửi yêu cầu ${action === 'stake' ? 'ủy quyền' : 'hủy ủy quyền'} · ${submitted.digest}. Yêu cầu được xử lý theo epoch.`,
      );
      let confirmed;
      try {
        confirmed = await client.core.waitForTransaction({
          digest: submitted.digest,
          timeout: 20_000,
        });
      } catch {
        saveTransaction({ ...tracked, status: 'unknown' });
        setStatus(
          `Đã gửi nhưng chưa xác nhận trong 20 giây. Digest: ${submitted.digest}. Tải lại vị thế sau khi mạng cập nhật.`,
        );
        return;
      }
      const outcome = confirmed.Transaction ?? confirmed.FailedTransaction;
      if (!outcome || outcome.digest !== submitted.digest) {
        saveTransaction({ ...tracked, status: 'unknown' });
        throw new Error('Phản hồi xác nhận không khớp digest. Kiểm tra lại trước khi tiếp tục.');
      }
      if (confirmed.FailedTransaction) {
        saveTransaction({ ...tracked, status: 'failed' });
        throw new Error('Giao dịch staking thất bại on-chain.');
      }
      saveTransaction({ ...tracked, status: 'confirmed' });
      await refresh();
      setAmount('');
    } catch (caught) {
      if (tracked && ['awaiting-signature', 'submitted'].includes(tracked.status)) {
        const rejected =
          typeof caught === 'object' &&
          caught !== null &&
          'code' in caught &&
          (caught.code === 4001 || caught.code === 4001000);
        saveTransaction({
          ...tracked,
          status: rejected && tracked.status === 'awaiting-signature' ? 'rejected' : 'unknown',
        });
      }
      setError(caught instanceof Error ? caught.message : 'Không hoàn tất được thao tác staking.');
    } finally {
      setBusy(false);
    }
  }

  async function checkTransaction(target: StakingRecord) {
    if (!target.digest || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await client.core.getTransaction({
        digest: target.digest,
        include: { effects: true },
      });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome || outcome.digest !== target.digest)
        throw new Error('Không tìm thấy digest staking trên Testnet.');
      const latest =
        readStakingHistory(target.owner).find((item) => item.digest === target.digest) ?? target;
      if (isFinalTransactionStatus(latest.status)) return;
      const failed =
        Boolean(result.FailedTransaction) || result.Transaction?.effects?.status.success === false;
      saveTransaction({ ...latest, status: failed ? 'failed' : 'confirmed' });
      if (failed) setError('Giao dịch staking thất bại on-chain.');
      else {
        setStatus(`Đã xác nhận giao dịch staking · ${target.digest}`);
        await refresh();
      }
    } catch {
      const latest =
        readStakingHistory(target.owner).find((item) => item.digest === target.digest) ?? target;
      if (latest.status !== 'superseded') saveTransaction({ ...latest, status: 'unknown' });
      setError('Chưa xác minh được giao dịch. Giữ digest và kiểm tra lại trước khi tiếp tục.');
    } finally {
      setBusy(false);
    }
  }

  function continueAnyway(target: StakingRecord) {
    if (!['awaiting-signature', 'unknown'].includes(target.status)) return;
    if (
      window.confirm(
        'Giao dịch staking cũ vẫn có thể hoàn tất trên Sui. Chỉ tiếp tục nếu bạn chấp nhận nguy cơ gửi trùng. Lịch sử sẽ được giữ lại.',
      )
    )
      saveTransaction({ ...target, status: 'superseded' });
  }

  if (!account)
    return (
      <section className={styles.root}>
        <h2>Staking SUI</h2>
        <p>Kết nối ví Sui để đọc vị thế và validator trên Testnet.</p>
      </section>
    );
  if (network !== 'testnet' || client.network !== 'testnet')
    return (
      <section className={styles.root}>
        <h2>Staking SUI</h2>
        <p>Chuyển ví sang Sui Testnet để dùng staking native.</p>
      </section>
    );

  return (
    <section className={styles.root} aria-labelledby="staking-title">
      <header className={styles.header}>
        <div>
          <h2 id="staking-title">Staking SUI trên Testnet</h2>
          <p>Validator và vị thế được đọc từ Sui. Thao tác cần ví ký.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading || busy}>
          Tải lại
        </button>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {!storageAvailable && (
        <p role="alert" className={styles.error}>
          Bộ nhớ trình duyệt không khả dụng. Digest đang hiển thị trong phiên này nhưng có thể không
          còn sau khi tải lại.
        </p>
      )}
      {history.length > 0 && (
        <section className={styles.positions} aria-label="Lịch sử giao dịch staking">
          <h3>Lịch sử giao dịch staking · {history.length}</h3>
          <ul>
            {[...history].reverse().map((item, index) => (
              <li key={`${item.digest ?? 'pending'}:${index}`}>
                {item.action?.replace(STAKING_ACTION, '')} · {item.status} ·{' '}
                {item.digest ? (
                  <a
                    href={`https://suiscan.xyz/testnet/tx/${item.digest}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.digest}
                  </a>
                ) : (
                  'Chưa có digest'
                )}
                {['awaiting-signature', 'submitted', 'unknown', 'superseded'].includes(
                  item.status,
                ) &&
                  item.digest && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void checkTransaction(item)}
                    >
                      Kiểm tra
                    </button>
                  )}
                {['awaiting-signature', 'unknown'].includes(item.status) && (
                  <button type="button" disabled={busy} onClick={() => continueAnyway(item)}>
                    Tiếp tục dù có nguy cơ gửi trùng
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className={styles.summary}>
        <div>
          <span>Số dư ví</span>
          <strong>{balance === undefined ? '—' : `${formatSui(balance)} SUI`}</strong>
        </div>
        <div>
          <span>Principal đang stake</span>
          <strong>{formatSui(totalPrincipal)} SUI</strong>
        </div>
        <p>
          Phần thưởng phụ thuộc exchange rate của pool; không ước tính khi chưa đủ dữ liệu epoch.
        </p>
      </div>
      {loading ? (
        <p role="status">Đang đọc validator và vị thế từ Sui Testnet…</p>
      ) : validators.length === 0 ? (
        <p>Không có validator active để hiển thị.</p>
      ) : (
        <div className={styles.columns}>
          <div className={styles.tableWrap}>
            <table>
              <caption>Validator active trên Sui Testnet</caption>
              <thead>
                <tr>
                  <th scope="col">Validator</th>
                  <th scope="col">Stake pool</th>
                  <th scope="col">Commission</th>
                </tr>
              </thead>
              <tbody>
                {validators.map((validator) => (
                  <tr key={validator.address}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-pressed={validator.address === selected}
                        onClick={() => {
                          setSelected(validator.address);
                          setReview(undefined);
                        }}
                      >
                        {validator.name}
                      </button>
                      <small>{validator.address}</small>
                    </th>
                    <td>{formatSui(validator.stake)} SUI</td>
                    <td>{formatUnits(validator.commissionBps, 2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={styles.actions}>
            <h3>{selectedValidator?.name ?? 'Chọn validator'}</h3>
            <label htmlFor="stake-amount">Số lượng SUI</label>
            <input
              id="stake-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setReview(undefined);
              }}
              placeholder="0.0"
            />
            <button
              type="button"
              disabled={busy || unresolved || !amount || !selectedValidator}
              onClick={() => void prepare('stake')}
            >
              Xem lại ủy quyền
            </button>
            {positions.length > 0 && (
              <>
                <label htmlFor="stake-position">Vị thế cần hủy ủy quyền</label>
                <select
                  id="stake-position"
                  value={withdrawId}
                  onChange={(event) => {
                    setWithdrawId(event.target.value);
                    setReview(undefined);
                  }}
                >
                  {positions.map((position) => (
                    <option key={position.id} value={position.id}>
                      {position.validatorName} · {formatSui(position.principal)} SUI ·{' '}
                      {position.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy || unresolved || !selectedPosition}
                  onClick={() => void prepare('withdraw')}
                >
                  Xem lại hủy ủy quyền
                </button>
              </>
            )}
            <p>Stake và unstake được đưa vào xử lý theo epoch; số dư không đổi ngay lập tức.</p>
          </div>
        </div>
      )}
      {review && (
        <aside className={styles.review} aria-label="Xem lại giao dịch staking">
          <h3>Xem lại trước khi ký</h3>
          <dl>
            <div>
              <dt>Thao tác</dt>
              <dd>{review.action === 'stake' ? 'Ủy quyền SUI' : 'Hủy ủy quyền toàn bộ vị thế'}</dd>
            </div>
            <div>
              <dt>Validator</dt>
              <dd>
                {review.action === 'stake'
                  ? validators.find((item) => item.address === review.validatorAddress)?.name
                  : positions.find((item) => item.id === review.stakeId)?.validatorName}
              </dd>
            </div>
            <div>
              <dt>Số lượng</dt>
              <dd>{formatSui(review.amount)} SUI</dd>
            </div>
            <div>
              <dt>Phí ước tính</dt>
              <dd>{formatUnits(review.gasEstimate, 9)} SUI</dd>
            </div>
          </dl>
          <p>
            Kiểm tra số lượng và phí trước khi ký trong ví. Yêu cầu được gửi lên Sui Testnet và xử
            lý theo epoch. Hủy ủy quyền áp dụng cho toàn bộ vị thế đã chọn.
          </p>
          <button type="button" onClick={() => void confirm()} disabled={busy || unresolved}>
            Ký và gửi yêu cầu
          </button>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setReview(undefined)}
            disabled={busy}
          >
            Hủy
          </button>
        </aside>
      )}
      {positions.length > 0 && (
        <div className={styles.positions}>
          <h3>Vị thế của ví</h3>
          <ul>
            {positions.map((position) => (
              <li key={position.id}>
                <span>
                  {position.validatorName} · {formatSui(position.principal)} SUI · epoch{' '}
                  {position.activationEpoch.toString()}
                </span>
                <code>{position.id}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      {status && (
        <p role="status" className={styles.status}>
          {status}
        </p>
      )}
    </section>
  );
}
