'use client';

import {
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { formatUnits } from '../lib/amounts';
import { MARKET } from '../lib/deepbook';
import { findOwnedBalanceManagers, type VerifiedBalanceManager } from '../lib/balance-manager';
import {
  extractCreatedSpotReferralId,
  prepareClaimSpotReferralFees,
  prepareCreateSpotReferral,
  prepareSetBalanceManagerSpotReferral,
  readSpotReferralBalances,
  verifySpotPoolReferral,
  type PoolReferral,
  type PreparedReferralTransaction,
  type ReferralBalancesRaw,
} from '../lib/spot-referral';
import { dAppKit } from '../lib/dapp-kit';
import styles from './spot-referral.module.css';
import {
  isFinalTransactionStatus,
  readTransactionHistory,
  writeTransactionHistory,
  type TransactionHistoryRecord,
  type TransactionStatus,
} from '../lib/transaction-history';

const MULTIPLIERS = Array.from({ length: 20 }, (_, index) => ((index + 1) / 10).toFixed(1));
type Review = { prepared: PreparedReferralTransaction; replacementConfirmed: boolean };
const REFERRAL_ACTION = 'referral:';
const REFERRAL_PENDING_PREFIX = 'whaledex:testnet:referral:pending:';
const referralStatusLabel: Record<TransactionStatus, string> = {
  'awaiting-signature': 'Đang chờ ký',
  submitted: 'Đã gửi, chờ xác nhận',
  confirmed: 'Đã xác nhận on-chain',
  failed: 'Thất bại on-chain',
  rejected: 'Đã từ chối ký',
  unknown: 'Chưa xác định kết quả',
  superseded: 'Đã tiếp tục sau cảnh báo; giao dịch cũ vẫn có thể hoàn tất',
};
type ReferralRecord = {
  network: string;
  scope?: string;
  owner: string;
  digest?: string;
  action: string;
  status: TransactionStatus;
  updatedAt: number;
  recovery?: string;
  [key: string]: unknown;
};

function timestamp() {
  return Date.now();
}

function readReferralHistory(owner: string): ReferralRecord[] {
  try {
    const records: ReferralRecord[] = readTransactionHistory(window.localStorage)
      .filter(
        (item) =>
          item.scope === 'referral' &&
          item.owner.toLowerCase() === owner.toLowerCase() &&
          item.action?.startsWith(REFERRAL_ACTION),
      )
      .map((item) => ({ ...item, action: item.action!, updatedAt: item.updatedAt }));
    const sidecar = JSON.parse(
      window.localStorage.getItem(`${REFERRAL_PENDING_PREFIX}${owner.toLowerCase()}`) ?? 'null',
    ) as ReferralRecord | null;
    if (
      sidecar &&
      typeof sidecar.owner === 'string' &&
      sidecar.owner?.toLowerCase() === owner.toLowerCase() &&
      sidecar.network === 'testnet' &&
      sidecar.scope === 'referral' &&
      typeof sidecar.action === 'string' &&
      sidecar.action.startsWith(REFERRAL_ACTION) &&
      typeof sidecar.updatedAt === 'number' &&
      (sidecar.digest === undefined || /^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(sidecar.digest))
    )
      records.push(sidecar);
    return records.sort((a, b) => a.updatedAt - b.updatedAt);
  } catch {
    return [];
  }
}

function saveReferralTransaction(candidate: ReferralRecord): boolean {
  const record = { ...candidate, updatedAt: timestamp() };
  try {
    if (!record.digest) {
      const current = readReferralHistory(record.owner).find((item) => !item.digest);
      const priority = (status: TransactionStatus) =>
        ['confirmed', 'failed', 'rejected'].includes(status) ? 2 : status === 'superseded' ? 1 : 0;
      if (current && priority(current.status) > priority(record.status)) return true;
      window.localStorage.setItem(
        `${REFERRAL_PENDING_PREFIX}${record.owner.toLowerCase()}`,
        JSON.stringify(record),
      );
      return true;
    }
    const records = readTransactionHistory(window.localStorage);
    writeTransactionHistory(window.localStorage, records, record as TransactionHistoryRecord);
    return true;
  } catch {
    return false;
  }
}

export function SpotReferral() {
  const account = useCurrentAccount({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  return <SpotReferralSession key={`${network}:${account?.address ?? 'disconnected'}`} />;
}

function SpotReferralSession() {
  const account = useCurrentAccount({ dAppKit });
  const client = useCurrentClient({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  const kit = useDAppKit(dAppKit);
  const [managers, setManagers] = useState<VerifiedBalanceManager[]>([]);
  const [managerId, setManagerId] = useState('');
  const [referralId, setReferralId] = useState('');
  const [referral, setReferral] = useState<PoolReferral>();
  const [balances, setBalances] = useState<ReferralBalancesRaw>();
  const [managerReferralId, setManagerReferralId] = useState<string | null>();
  const [history, setHistory] = useState<ReferralRecord[]>(() =>
    account ? readReferralHistory(account.address) : [],
  );
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [pendingMintDigest, setPendingMintDigest] = useState(
    () =>
      (account ? readReferralHistory(account.address) : []).find(
        (record) =>
          record.action === `${REFERRAL_ACTION}create-referral` &&
          record.digest &&
          (record.recovery === 'mint-id' ||
            ['awaiting-signature', 'submitted', 'unknown'].includes(record.status)),
      )?.digest ?? '',
  );
  const [multiplier, setMultiplier] = useState('');
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const loadVersion = useRef(0);
  const unresolved = history.some((item) =>
    ['awaiting-signature', 'submitted', 'unknown'].includes(item.status),
  );

  function saveTransaction(candidate: ReferralRecord) {
    const stamped = { ...candidate, scope: 'referral', updatedAt: timestamp() };
    if (saveReferralTransaction(stamped)) {
      setHistory(readReferralHistory(stamped.owner));
      return;
    }
    setStorageAvailable(false);
    setHistory((current) => {
      const id = stamped.digest ?? 'pending';
      const index = current.findIndex((item) => (item.digest ?? 'pending') === id);
      if (index < 0) return [...current, stamped];
      const next = [...current];
      const prior = next[index]!;
      const priority = (record: ReferralRecord) =>
        isFinalTransactionStatus(record.status) ? 2 : record.status === 'superseded' ? 1 : 0;
      if (priority(prior) > priority(stamped)) return next;
      next[index] = stamped;
      return next;
    });
  }

  useEffect(() => {
    if (!account) return;
    const owner = account.address;
    function onStorage(event: StorageEvent) {
      if (
        event.key !== null &&
        !event.key.startsWith('whaledex:transaction:v2:') &&
        !event.key.startsWith(REFERRAL_PENDING_PREFIX)
      )
        return;
      const next = readReferralHistory(owner);
      setHistory(next);
      setPendingMintDigest(
        next.find(
          (record) =>
            record.action === `${REFERRAL_ACTION}create-referral` &&
            record.digest &&
            (record.recovery === 'mint-id' ||
              ['awaiting-signature', 'submitted', 'unknown'].includes(record.status)),
        )?.digest ?? '',
      );
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [account]);

  const refreshManagers = useCallback(async () => {
    if (!account || network !== 'testnet' || client.network !== 'testnet') {
      setManagers([]);
      setManagerId('');
      return;
    }
    const owned = await findOwnedBalanceManagers(client, account.address);
    setManagers(owned);
    setManagerId((current) =>
      owned.some((manager) => manager.id === current) ? current : (owned[0]?.id ?? ''),
    );
  }, [account, client, network]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active)
        void refreshManagers().catch((caught) =>
          setError(caught instanceof Error ? caught.message : 'Không đọc được BalanceManager.'),
        );
    });
    return () => {
      active = false;
      loadVersion.current += 1;
    };
  }, [refreshManagers]);

  const selectedManager = useMemo(
    () => managers.find((manager) => manager.id === managerId),
    [managerId, managers],
  );
  const isReferralOwner = Boolean(
    referral &&
    account &&
    normalizeSuiAddress(referral.owner) === normalizeSuiAddress(account.address),
  );

  async function loadReferral() {
    if (!account || !referralId.trim()) return;
    const version = ++loadVersion.current;
    setLoading(true);
    setError('');
    setStatus('');
    setReferral(undefined);
    setBalances(undefined);
    setReview(undefined);
    try {
      const [verified, earned] = await Promise.all([
        verifySpotPoolReferral(client, account.address, referralId.trim()),
        readSpotReferralBalances(client, account.address, referralId.trim()),
      ]);
      if (version !== loadVersion.current) return;
      setReferral(verified);
      setReferralId(verified.id);
      setBalances(earned);
    } catch (caught) {
      if (version === loadVersion.current)
        setError(caught instanceof Error ? caught.message : 'Không đọc được referral DeepBook.');
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }

  async function prepareCreate() {
    if (!account || busy || unresolved || !multiplier) return;
    setError('');
    setStatus('');
    try {
      const prepared = await prepareCreateSpotReferral(client, account.address, Number(multiplier));
      setReview({ prepared, replacementConfirmed: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không mô phỏng được việc tạo referral.');
    }
  }

  async function prepareSetReferral() {
    if (!account || !selectedManager || !referral || busy || unresolved) return;
    setError('');
    setStatus('');
    try {
      const prepared = await prepareSetBalanceManagerSpotReferral(
        client,
        account.address,
        selectedManager.id,
        referral.id,
      );
      setManagerReferralId(prepared.existingReferralId ?? null);
      setReview({
        prepared,
        replacementConfirmed:
          !prepared.existingReferralId || prepared.existingReferralId === prepared.referralId,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không mô phỏng được việc gắn referral.');
    }
  }

  async function prepareClaim() {
    if (!account || !referral || !isReferralOwner || busy || unresolved) return;
    setError('');
    setStatus('');
    try {
      const prepared = await prepareClaimSpotReferralFees(client, account.address, referral.id);
      setReview({ prepared, replacementConfirmed: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không mô phỏng được việc nhận phí.');
    }
  }

  async function confirmReview() {
    if (!account || !review || busy || unresolved) return;
    if (
      review.prepared.action === 'set-manager-referral' &&
      review.prepared.existingReferralId &&
      !review.replacementConfirmed
    ) {
      setError('Xác nhận thay referral hiện tại của BalanceManager trước khi ký.');
      return;
    }
    setBusy(true);
    setError('');
    setStatus('');
    const prepared = review.prepared;
    setReview(undefined);
    let tracked: ReferralRecord | undefined;
    try {
      const active = kit.stores.$connection.get().account;
      if (
        !active ||
        normalizeSuiAddress(active.address) !== normalizeSuiAddress(account.address) ||
        !active.chains.includes('sui:testnet') ||
        kit.stores.$currentNetwork.get() !== 'testnet' ||
        network !== 'testnet' ||
        client.network !== 'testnet'
      ) {
        throw new Error('Ví hoặc mạng đã đổi. Kết nối ví Sui Testnet rồi thử lại.');
      }
      const existing = readReferralHistory(account.address).find((item) =>
        ['awaiting-signature', 'submitted', 'unknown'].includes(item.status),
      );
      if (existing)
        throw new Error('Có giao dịch referral chưa rõ kết quả. Kiểm tra trước khi tiếp tục.');
      let preparedDigest: string | undefined;
      try {
        preparedDigest = await prepared.transaction.getDigest();
      } catch {
        // Keep an awaiting record even when the wallet SDK cannot provide a local digest.
      }
      tracked = {
        network: 'testnet',
        scope: 'referral',
        owner: account.address,
        digest: preparedDigest,
        action: `${REFERRAL_ACTION}${prepared.action}`,
        status: 'awaiting-signature',
        updatedAt: timestamp(),
        managerId: prepared.managerId,
        referralId: prepared.referralId,
      };
      saveTransaction(tracked);
      const result = await kit.signAndExecuteTransaction({
        transaction: prepared.transaction,
        account: active,
        network: 'testnet',
      });
      const submitted = result.Transaction ?? result.FailedTransaction;
      if (!submitted) throw new Error('Ví chưa trả về trạng thái giao dịch.');
      if (!preparedDigest || preparedDigest !== submitted.digest) {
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
        throw new Error('Giao dịch referral thất bại on-chain.');
      }
      setStatus(`Đã gửi giao dịch ${prepared.action}. Digest: ${submitted.digest}`);
      let confirmed;
      try {
        confirmed = await client.core.waitForTransaction({
          digest: submitted.digest,
          timeout: 20_000,
        });
      } catch {
        if (prepared.action === 'create-referral') setPendingMintDigest(submitted.digest);
        saveTransaction({ ...tracked, status: 'unknown' });
        setStatus(
          `Đã gửi nhưng chưa xác nhận. Digest: ${submitted.digest}. Không gửi lại giao dịch này.`,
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
        throw new Error('Giao dịch referral thất bại on-chain.');
      }
      tracked = {
        ...tracked,
        status: 'confirmed',
        ...(prepared.action === 'create-referral' ? { recovery: 'mint-id' } : {}),
      };
      saveTransaction(tracked);
      if (prepared.action === 'create-referral') {
        setPendingMintDigest(submitted.digest);
        const execution = await client.core.getTransaction({
          digest: submitted.digest,
          include: { effects: true, objectTypes: true },
        });
        await finishMint(submitted.digest, execution);
      } else {
        const successStatus =
          prepared.action === 'set-manager-referral'
            ? `Đã gắn referral vào BalanceManager ${prepared.managerId}. Digest: ${submitted.digest}`
            : `Đã nhận phí referral về ví. Digest: ${submitted.digest}`;
        if (prepared.action === 'set-manager-referral')
          setManagerReferralId(prepared.referralId ?? null);
        setStatus(successStatus);
        await loadReferral();
        setStatus(successStatus);
      }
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
      setError(
        caught instanceof Error ? caught.message : 'Không xác nhận được giao dịch referral.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function finishMint(
    digest: string,
    execution?: Parameters<typeof extractCreatedSpotReferralId>[1],
  ) {
    const tx =
      execution ??
      (await client.core.getTransaction({
        digest,
        include: { effects: true, objectTypes: true },
      }));
    const createdId = await extractCreatedSpotReferralId(client, tx);
    setPendingMintDigest('');
    const saved = readReferralHistory(account?.address ?? '').find(
      (item) => item.digest === digest,
    );
    if (saved) saveTransaction({ ...saved, status: 'confirmed', recovery: undefined });
    setReferralId(createdId);
    setStatus(
      `Referral SUI/DBUSDC đã được tạo. Mã on-chain: ${createdId}. Chia sẻ riêng mã này, không phải mã mời WhaleDEX.`,
    );
    setReferral(undefined);
    setBalances(undefined);
  }

  async function recoverMint() {
    if (!pendingMintDigest || busy) return;
    setBusy(true);
    setError('');
    try {
      await finishMint(pendingMintDigest);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Chưa đọc được referral ID. Hãy thử khôi phục bằng cùng digest.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkTransaction(target: ReferralRecord) {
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
        throw new Error('Không tìm thấy digest referral trên Testnet.');
      const latest =
        readReferralHistory(target.owner).find((item) => item.digest === target.digest) ?? target;
      if (isFinalTransactionStatus(latest.status)) return;
      const failed =
        Boolean(result.FailedTransaction) || result.Transaction?.effects?.status.success === false;
      const next: ReferralRecord = { ...latest, status: failed ? 'failed' : 'confirmed' };
      if (!failed && latest.action === `${REFERRAL_ACTION}create-referral`)
        next.recovery = 'mint-id';
      saveTransaction(next);
      if (failed) setError('Giao dịch referral thất bại on-chain.');
      else if (latest.action === `${REFERRAL_ACTION}create-referral`)
        setPendingMintDigest(target.digest);
      else {
        await loadReferral();
        setStatus(`Đã xác nhận giao dịch referral · ${target.digest}`);
      }
    } catch {
      const latest =
        readReferralHistory(target.owner).find((item) => item.digest === target.digest) ?? target;
      if (latest.status !== 'superseded') saveTransaction({ ...latest, status: 'unknown' });
      setError('Chưa xác minh được giao dịch. Giữ digest và kiểm tra lại trước khi tiếp tục.');
    } finally {
      setBusy(false);
    }
  }

  function continueAnyway(target: ReferralRecord) {
    if (!['awaiting-signature', 'unknown'].includes(target.status)) return;
    if (
      window.confirm(
        'Giao dịch referral cũ vẫn có thể hoàn tất trên Sui. Chỉ tiếp tục nếu bạn chấp nhận nguy cơ gửi trùng. Bản ghi sẽ được giữ trong lịch sử.',
      )
    )
      saveTransaction({ ...target, status: 'superseded' });
  }

  if (!account)
    return (
      <section className={styles.root}>
        <h2>DeepBook referral fees</h2>
        <p>Kết nối ví Sui để tạo referral hoặc đọc phí của một referral ID.</p>
      </section>
    );
  if (network !== 'testnet' || client.network !== 'testnet')
    return (
      <section className={styles.root}>
        <h2>DeepBook referral fees</h2>
        <p>Chuyển ví sang Sui Testnet để dùng referral trên pool SUI/DBUSDC.</p>
      </section>
    );

  return (
    <section className={styles.root} aria-labelledby="spot-referral-title">
      <header className={styles.header}>
        <div>
          <h2 id="spot-referral-title">Phí referral DeepBook · SUI/DBUSDC</h2>
          <p>Referral pool on-chain độc lập với mã mời WhaleDEX.</p>
        </div>
        <button
          type="button"
          onClick={() =>
            void refreshManagers().catch((caught) =>
              setError(caught instanceof Error ? caught.message : 'Không tải được BalanceManager.'),
            )
          }
          disabled={loading || busy}
        >
          Tải lại tài khoản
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
        <section className={styles.panel} aria-label="Lịch sử giao dịch referral">
          <h3>Lịch sử referral · {history.length}</h3>
          <ul>
            {[...history].reverse().map((item, index) => (
              <li key={`${item.digest ?? 'pending'}:${index}`}>
                {item.action.replace(REFERRAL_ACTION, '')} · {referralStatusLabel[item.status]} ·{' '}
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
      <p className={styles.note}>
        Chỉ lệnh taker dùng BalanceManager đã gắn referral mới có thể tạo phí. Maker orders không
        tạo referral fees; không có mức thưởng cố định.
      </p>
      <div className={styles.columns}>
        <div className={styles.panel}>
          <h3>Tạo referral pool</h3>
          <p>Chọn multiplier do DeepBook hỗ trợ, từ 0,1x đến 2,0x theo bước 0,1x.</p>
          <label htmlFor="spot-referral-multiplier">Multiplier</label>
          <select
            id="spot-referral-multiplier"
            value={multiplier}
            onChange={(event) => {
              setMultiplier(event.target.value);
              setReview(undefined);
            }}
          >
            <option value="">Chọn multiplier</option>
            {MULTIPLIERS.map((value) => (
              <option key={value} value={value}>
                {value}x
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void prepareCreate()}
            disabled={busy || unresolved || Boolean(pendingMintDigest) || !multiplier}
          >
            Mô phỏng tạo referral
          </button>
          <p>Sau khi xác nhận, chia sẻ referral ID riêng với app invite code.</p>
        </div>
        <div className={styles.panel}>
          <h3>Đọc hoặc dùng referral ID</h3>
          <label htmlFor="spot-referral-id">Referral ID DeepBook</label>
          <input
            id="spot-referral-id"
            value={referralId}
            onChange={(event) => {
              setReferralId(event.target.value);
              setReferral(undefined);
              setBalances(undefined);
              setReview(undefined);
            }}
            placeholder="0x…"
          />
          <button
            type="button"
            onClick={() => void loadReferral()}
            disabled={loading || busy || !referralId.trim()}
          >
            Xác minh referral ID
          </button>
          {referral && balances && (
            <div className={styles.data}>
              <dl>
                <div>
                  <dt>Chủ sở hữu</dt>
                  <dd>{referral.owner}</dd>
                </div>
                <div>
                  <dt>Pool</dt>
                  <dd>SUI/DBUSDC · multiplier {referral.multiplier.toFixed(1)}x</dd>
                </div>
              </dl>
              <h4>Phí đang tích lũy</h4>
              <dl>
                <div>
                  <dt>SUI</dt>
                  <dd>{formatUnits(balances.base, MARKET.base.decimals)}</dd>
                </div>
                <div>
                  <dt>DBUSDC</dt>
                  <dd>{formatUnits(balances.quote, MARKET.quote.decimals)}</dd>
                </div>
                <div>
                  <dt>DEEP</dt>
                  <dd>{formatUnits(balances.deep, MARKET.fee.decimals)}</dd>
                </div>
              </dl>
              <label htmlFor="spot-referral-manager">BalanceManager đã đăng ký</label>
              <select
                id="spot-referral-manager"
                value={managerId}
                onChange={(event) => {
                  setManagerId(event.target.value);
                  setManagerReferralId(undefined);
                  setReview(undefined);
                }}
              >
                <option value="">Chọn tài khoản</option>
                {managers.map((manager, index) => (
                  <option key={manager.id} value={manager.id}>
                    Tài khoản {index + 1} · {manager.id.slice(0, 8)}
                  </option>
                ))}
              </select>
              {managerReferralId !== undefined && (
                <p>Referral đang gắn: {managerReferralId ?? 'chưa gắn'}</p>
              )}
              <button
                type="button"
                onClick={() => void prepareSetReferral()}
                disabled={busy || unresolved || !selectedManager}
              >
                Gắn referral vào tài khoản
              </button>
              {isReferralOwner && (
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => void prepareClaim()}
                  disabled={
                    busy || unresolved || !(balances.base || balances.quote || balances.deep)
                  }
                >
                  Nhận phí về ví
                </button>
              )}
              {!isReferralOwner && (
                <p>
                  Chỉ referral owner {referral.owner.slice(0, 10)}… mới có thể nhận các phí này.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      {loading && <p role="status">Đang xác minh referral, pool và số dư phí on-chain…</p>}
      {pendingMintDigest && (
        <aside className={styles.review} aria-label="Khôi phục referral đã gửi">
          <h3>Đọc ID của referral đã gửi</h3>
          <p>Giao dịch đã được gửi. Dùng cùng digest để khôi phục, không tạo referral khác.</p>
          <code>{pendingMintDigest}</code>
          <button type="button" onClick={() => void recoverMint()} disabled={busy}>
            Khôi phục referral ID
          </button>
        </aside>
      )}
      {managers.length === 0 && !loading && (
        <p className={styles.empty}>
          Chưa tìm thấy BalanceManager đã đăng ký thuộc ví này. Referral vẫn có thể được đọc hoặc
          tạo.
        </p>
      )}
      {review && (
        <aside className={styles.review} aria-label="Xem lại giao dịch referral">
          <h3>Xem lại trước khi ký</h3>
          <dl>
            <div>
              <dt>Thao tác</dt>
              <dd>
                {review.prepared.action === 'create-referral'
                  ? 'Tạo referral SUI/DBUSDC'
                  : review.prepared.action === 'set-manager-referral'
                    ? 'Gắn referral vào BalanceManager'
                    : 'Nhận phí referral'}
              </dd>
            </div>
            {review.prepared.multiplier !== undefined && (
              <div>
                <dt>Multiplier</dt>
                <dd>{review.prepared.multiplier.toFixed(1)}x</dd>
              </div>
            )}
            {review.prepared.referralId && (
              <div>
                <dt>Referral ID</dt>
                <dd>
                  <code>{review.prepared.referralId}</code>
                </dd>
              </div>
            )}
            {review.prepared.managerId && (
              <div>
                <dt>BalanceManager</dt>
                <dd>
                  <code>{review.prepared.managerId}</code>
                </dd>
              </div>
            )}
            {review.prepared.existingReferralId && (
              <div>
                <dt>Referral hiện tại</dt>
                <dd>
                  <code>{review.prepared.existingReferralId}</code>
                </dd>
              </div>
            )}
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
          {review.prepared.action === 'set-manager-referral' &&
            review.prepared.existingReferralId && (
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={review.replacementConfirmed}
                  onChange={(event) =>
                    setReview({ ...review, replacementConfirmed: event.target.checked })
                  }
                />{' '}
                Thay referral đang gắn cho pool SUI/DBUSDC
              </label>
            )}
          <button type="button" onClick={() => void confirmReview()} disabled={busy || unresolved}>
            Ký và gửi giao dịch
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
      {status && (
        <p role="status" className={styles.status}>
          {status}
        </p>
      )}
    </section>
  );
}
