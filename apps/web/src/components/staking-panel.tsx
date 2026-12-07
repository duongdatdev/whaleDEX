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

const formatSui = (amount: bigint) => formatUnits(amount, 9);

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
  const requestVersion = useRef(0);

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
    if (!account || (action === 'stake' && !selectedValidator) || busy) return;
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
      const result = await kit.signAndExecuteTransaction({
        transaction: prepared.transaction,
        account: active,
        network: 'testnet',
      });
      const submitted = result.Transaction ?? result.FailedTransaction;
      if (!submitted) throw new Error('Ví chưa trả về trạng thái giao dịch.');
      if (result.FailedTransaction) throw new Error('Giao dịch staking bị từ chối on-chain.');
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
        setStatus(
          `Đã gửi nhưng chưa xác nhận trong 20 giây. Digest: ${submitted.digest}. Tải lại vị thế sau khi mạng cập nhật.`,
        );
        return;
      }
      if (confirmed.FailedTransaction) throw new Error('Giao dịch staking thất bại on-chain.');
      await refresh();
      setAmount('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không hoàn tất được thao tác staking.');
    } finally {
      setBusy(false);
    }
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
              disabled={busy || !amount || !selectedValidator}
              onClick={() => void prepare('stake')}
            >
              Mô phỏng ủy quyền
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
                  disabled={busy || !selectedPosition}
                  onClick={() => void prepare('withdraw')}
                >
                  Mô phỏng hủy ủy quyền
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
            <div>
              <dt>Digest mô phỏng</dt>
              <dd>
                <code>{review.digest}</code>
              </dd>
            </div>
          </dl>
          <p>
            Stake hoặc unstake được xử lý theo epoch. Hủy ủy quyền áp dụng cho toàn bộ đối tượng đã
            chọn.
          </p>
          <button type="button" onClick={() => void confirm()} disabled={busy}>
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
