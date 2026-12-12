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
import {
  isFinalTransactionStatus,
  readTransactionHistory,
  writeTransactionHistory,
  type TransactionHistoryRecord,
  type TransactionStatus,
} from '../lib/transaction-history';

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
type SubaccountRecord = {
  network: string;
  scope?: string;
  owner: string;
  digest?: string;
  action: string;
  status: TransactionStatus;
  updatedAt: number;
  pendingId?: string;
  managerId?: string;
  recovery?: string;
  [key: string]: unknown;
};
const HISTORY_SCOPE = 'subaccounts';
const ACTION_PREFIX = 'subaccounts:';
const PENDING_KEY = 'whaledex:testnet:subaccounts:pending:';
function timestamp() {
  return Date.now();
}
function createPendingId() {
  return `${timestamp()}-${Math.random().toString(36).slice(2)}`;
}
const labels: Record<TransactionStatus, string> = {
  'awaiting-signature': 'Đang chờ ký',
  submitted: 'Đã gửi, chờ xác nhận',
  confirmed: 'Đã xác nhận on-chain',
  failed: 'Thất bại on-chain',
  rejected: 'Đã từ chối ký',
  unknown: 'Chưa xác định kết quả',
  superseded: 'Đã tiếp tục sau cảnh báo; giao dịch cũ vẫn có thể hoàn tất',
};

function readHistory(owner: string): SubaccountRecord[] {
  try {
    const records = readTransactionHistory(window.localStorage).filter(
      (record) =>
        record.scope === HISTORY_SCOPE &&
        record.owner.toLowerCase() === owner.toLowerCase() &&
        record.action?.startsWith(ACTION_PREFIX),
    ) as SubaccountRecord[];
    const pendingPrefix = `${PENDING_KEY}${owner.toLowerCase()}`;
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const storageKey = window.localStorage.key(index);
      if (
        !storageKey ||
        !(storageKey === pendingPrefix || storageKey.startsWith(`${pendingPrefix}:`))
      )
        continue;
      try {
        const pending = JSON.parse(
          window.localStorage.getItem(storageKey) ?? 'null',
        ) as SubaccountRecord | null;
        if (
          pending &&
          pending.scope === HISTORY_SCOPE &&
          pending.owner?.toLowerCase() === owner.toLowerCase() &&
          pending.network === 'testnet' &&
          pending.action?.startsWith(ACTION_PREFIX) &&
          typeof pending.updatedAt === 'number' &&
          (pending.digest === undefined || /^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(pending.digest))
        )
          records.push(pending);
      } catch {
        // Ignore a damaged pending item without hiding the rest of the history.
      }
    }
    return records.sort((a, b) => a.updatedAt - b.updatedAt);
  } catch {
    return [];
  }
}

function mergeHistoryRecord(current: SubaccountRecord | undefined, next: SubaccountRecord) {
  if (!current) return next;
  const priority = (status: TransactionStatus) =>
    ['confirmed', 'failed', 'rejected'].includes(status) ? 2 : status === 'superseded' ? 1 : 0;
  if (priority(current.status) !== priority(next.status))
    return priority(current.status) > priority(next.status) ? current : next;
  return current.updatedAt >= next.updatedAt ? current : next;
}

const localOperationLeases = new Set<string>();
async function withOperationLease<T>(owner: string, operation: () => Promise<T>): Promise<T> {
  const leaseName = `whaledex:operation:testnet:subaccounts:${owner.toLowerCase()}`;
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(
      leaseName,
      { mode: 'exclusive', ifAvailable: true },
      async (lock) => {
        if (!lock)
          throw new Error(
            'Giao dịch tài khoản phụ đang chạy ở tab khác. Kiểm tra lịch sử trước khi tiếp tục.',
          );
        return operation();
      },
    );
  }
  if (localOperationLeases.has(leaseName))
    throw new Error('Giao dịch tài khoản phụ đang chạy. Chờ hoàn tất rồi kiểm tra lịch sử.');
  localOperationLeases.add(leaseName);
  const token = createPendingId();
  let storage: Storage | undefined;
  let refreshTimer: ReturnType<typeof setInterval> | undefined;
  try {
    try {
      storage = window.localStorage;
      const key = `${leaseName}:lease`;
      const current = JSON.parse(storage.getItem(key) ?? 'null') as {
        token?: string;
        expiresAt?: number;
      } | null;
      if (current?.token && (current.expiresAt ?? 0) > timestamp())
        throw new Error(
          'Giao dịch tài khoản phụ đang chạy ở tab khác. Kiểm tra lịch sử trước khi tiếp tục.',
        );
      const lease = JSON.stringify({ token, expiresAt: timestamp() + 300_000 });
      storage.setItem(key, lease);
      if (
        (JSON.parse(storage.getItem(key) ?? 'null') as { token?: string } | null)?.token !== token
      )
        throw new Error('Không khóa được thao tác tài khoản phụ ở tab khác.');
      refreshTimer = setInterval(() => {
        try {
          const active = JSON.parse(storage!.getItem(key) ?? 'null') as { token?: string } | null;
          if (active?.token === token)
            storage!.setItem(key, JSON.stringify({ token, expiresAt: timestamp() + 300_000 }));
        } catch {
          // The operation can continue with the in-memory lease if storage is interrupted.
        }
      }, 60_000);
    } catch (caught) {
      if (
        caught instanceof Error &&
        (caught.message.includes('đang chạy') || caught.message.includes('Không khóa được'))
      )
        throw caught;
      storage = undefined;
    }
    return await operation();
  } finally {
    if (refreshTimer) clearInterval(refreshTimer);
    if (storage) {
      try {
        const key = `${leaseName}:lease`;
        const active = JSON.parse(storage.getItem(key) ?? 'null') as { token?: string } | null;
        if (active?.token === token) storage.removeItem(key);
      } catch {
        // Expiration allows recovery if lease release storage fails.
      }
    }
    localOperationLeases.delete(leaseName);
  }
}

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
  const [registrationReviewId, setRegistrationReviewId] = useState('');
  const [registrationVerifiedAbsent, setRegistrationVerifiedAbsent] = useState(false);
  const [registrationDismissed, setRegistrationDismissed] = useState(false);
  const [history, setHistory] = useState<SubaccountRecord[]>(() =>
    account ? readHistory(account.address) : [],
  );
  const [storageAvailable, setStorageAvailable] = useState(true);
  const unresolved = history.some(
    (record) =>
      ['awaiting-signature', 'submitted', 'unknown'].includes(record.status) ||
      (record.action === `${ACTION_PREFIX}create` &&
        record.recovery === 'resolve-manager' &&
        record.status !== 'superseded'),
  );
  const pendingCreation = [...history]
    .reverse()
    .find(
      (record) =>
        record.action === `${ACTION_PREFIX}create` &&
        record.digest &&
        (record.recovery === 'resolve-manager' ||
          ['submitted', 'unknown', 'awaiting-signature'].includes(record.status)),
    );
  const registrationTarget = registrationDismissed
    ? ''
    : registrationReviewId ||
      [...history]
        .reverse()
        .find(
          (record) =>
            record.action === `${ACTION_PREFIX}create` &&
            record.status === 'confirmed' &&
            record.recovery === 'registration' &&
            typeof record.managerId === 'string',
        )?.managerId ||
      '';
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

  useEffect(() => {
    if (!account) return;
    const sync = () => {
      try {
        setHistory(readHistory(account.address));
        setStorageAvailable(true);
      } catch {
        setStorageAvailable(false);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [account]);

  const coin = COINS.find((item) => item.key === coinKey)!;

  function saveRecord(candidate: SubaccountRecord) {
    const stamped = { ...candidate, updatedAt: timestamp() };
    stamped.pendingId ??= createPendingId();
    const pendingKey = `${PENDING_KEY}${stamped.owner.toLowerCase()}:${stamped.pendingId}`;
    let persisted = false;
    try {
      if (!stamped.digest) {
        window.localStorage.setItem(pendingKey, JSON.stringify(stamped));
      } else {
        writeTransactionHistory(
          window.localStorage,
          readTransactionHistory(window.localStorage),
          stamped as TransactionHistoryRecord,
        );
      }
      persisted = true;
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
    setHistory((current) => {
      const merged = new Map<string, SubaccountRecord>();
      const identity = (item: SubaccountRecord) =>
        item.digest ? `${item.digest}:${item.action}` : `pending:${item.pendingId ?? item.action}`;
      for (const item of [...current, ...(persisted ? readHistory(stamped.owner) : [])]) {
        const key = identity(item);
        merged.set(key, mergeHistoryRecord(merged.get(key), item));
      }
      const key = identity(stamped);
      merged.set(key, mergeHistoryRecord(merged.get(key), stamped));
      return [...merged.values()].sort((a, b) => a.updatedAt - b.updatedAt);
    });
  }

  async function execute(
    transaction: Transaction,
    action: string,
    extra: Pick<Partial<SubaccountRecord>, 'managerId' | 'recovery'> = {},
  ) {
    if (!account) throw new Error('Kết nối ví trước khi tiếp tục.');
    return withOperationLease(account.address, async () => {
      const unresolvedRecord = readHistory(account.address).find(
        (record) =>
          ['awaiting-signature', 'submitted', 'unknown'].includes(record.status) ||
          (record.action === `${ACTION_PREFIX}create` &&
            record.recovery === 'resolve-manager' &&
            record.status !== 'superseded'),
      );
      if (unresolvedRecord)
        throw new Error('Có giao dịch tài khoản phụ chưa rõ kết quả. Kiểm tra trước khi tiếp tục.');
      if (action === 'register' && extra.managerId) {
        const alreadyRegistered = await listSubaccounts(client, account.address);
        if (alreadyRegistered.some((manager) => manager.id === extra.managerId)) {
          await clearRegistrationRecovery(extra.managerId);
          throw new Error(
            'BalanceManager đã đăng ký on-chain. Đã kiểm tra, không gửi giao dịch trùng.',
          );
        }
      }
      const active = kit.stores.$connection.get().account;
      if (
        !active ||
        active.address.toLowerCase() !== account.address.toLowerCase() ||
        !active.chains.includes('sui:testnet') ||
        kit.stores.$currentNetwork.get() !== 'testnet' ||
        network !== 'testnet' ||
        client.network !== 'testnet'
      ) {
        throw new Error('Ví hoặc mạng đã đổi. Kết nối ví Sui Testnet rồi thử lại.');
      }
      let preparedDigest: string | undefined;
      try {
        preparedDigest = await transaction.getDigest();
      } catch {
        // Retain a digestless placeholder until the wallet returns its submitted digest.
      }
      let tracked: SubaccountRecord = {
        ...extra,
        network: 'testnet',
        scope: HISTORY_SCOPE,
        owner: account.address,
        digest: preparedDigest,
        action: `${ACTION_PREFIX}${action}`,
        status: 'awaiting-signature',
        updatedAt: timestamp(),
        pendingId: createPendingId(),
      };
      saveRecord(tracked);
      let result;
      try {
        result = await kit.signAndExecuteTransaction({
          transaction,
          account: active,
          network: 'testnet',
        });
      } catch (caught) {
        const rejected =
          typeof caught === 'object' &&
          caught !== null &&
          'code' in caught &&
          ((caught as { code?: unknown }).code === 4001 ||
            (caught as { code?: unknown }).code === 4001000);
        saveRecord({ ...tracked, status: rejected ? 'rejected' : 'unknown' });
        throw caught;
      }
      const submitted = result.Transaction ?? result.FailedTransaction;
      if (!submitted) {
        saveRecord({ ...tracked, status: 'unknown' });
        throw new Error('Ví chưa trả digest giao dịch. Hãy kiểm tra lịch sử trước khi tiếp tục.');
      }
      if (!preparedDigest || preparedDigest !== submitted.digest)
        saveRecord({
          ...tracked,
          status: 'superseded',
          action: `${tracked.action} · Digest ban đầu`,
        });
      tracked = { ...tracked, digest: submitted.digest, status: 'submitted' };
      saveRecord(tracked);
      if (result.FailedTransaction) {
        saveRecord({ ...tracked, status: 'failed' });
        throw new Error('Giao dịch thất bại on-chain.');
      }
      let confirmed;
      try {
        confirmed = await client.core.waitForTransaction({
          digest: submitted.digest,
          timeout: 20_000,
        });
      } catch {
        saveRecord({ ...tracked, status: 'unknown' });
        setStatus(
          `Đã gửi giao dịch nhưng chưa xác nhận. Digest: ${submitted.digest}. Không gửi lại giao dịch này.`,
        );
        return { digest: submitted.digest, confirmed: false };
      }
      const outcome = confirmed.Transaction ?? confirmed.FailedTransaction;
      if (!outcome || outcome.digest !== submitted.digest) {
        saveRecord({ ...tracked, status: 'unknown' });
        throw new Error('Phản hồi xác nhận không khớp digest. Kiểm tra trước khi tiếp tục.');
      }
      const transactionSucceeded = (
        confirmed.Transaction as unknown as
          { effects?: { status?: { success?: boolean } } } | undefined
      )?.effects?.status?.success;
      if (transactionSucceeded === false) {
        saveRecord({ ...tracked, status: 'failed' });
        throw new Error('Giao dịch thất bại on-chain.');
      }
      saveRecord({ ...tracked, status: 'confirmed' });
      return { digest: submitted.digest, confirmed: true };
    });
  }

  async function resolveCreatedManager(digest: string) {
    if (!account) return;
    const result = await client.core.getTransaction({
      digest,
      include: { effects: true, objectTypes: true },
    });
    const outcome = result.Transaction ?? result.FailedTransaction;
    if (!outcome || outcome.digest !== digest)
      throw new Error('Không xác minh được digest tạo BalanceManager.');
    const creation = readHistory(account.address).find(
      (record) => record.digest === digest && record.action === `${ACTION_PREFIX}create`,
    );
    if (result.FailedTransaction || result.Transaction?.effects?.status.success === false) {
      if (creation) saveRecord({ ...creation, status: 'failed', recovery: undefined });
      throw new Error('Giao dịch tạo BalanceManager thất bại on-chain.');
    }
    if (creation) saveRecord({ ...creation, status: 'confirmed', recovery: 'resolve-manager' });
    const managerId = await resolveCreatedSubaccount(client, result);
    if (creation)
      saveRecord({ ...creation, status: 'confirmed', recovery: 'registration', managerId });
    setRegistrationReviewId(managerId);
    setRegistrationDismissed(false);
    setStatus(`Đã tạo BalanceManager ${managerId}. Xem lại giao dịch đăng ký riêng trước khi ký.`);
    await refresh();
  }

  async function createManager() {
    if (!account || busy || unresolved) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const prepared = await prepareSubaccountCreation(client, account.address);
      const created = await execute(prepared, 'create', { recovery: 'resolve-manager' });
      if (!created.confirmed) {
        return;
      }
      await resolveCreatedManager(created.digest);
      setCreateReview(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tạo được tài khoản phụ.');
    } finally {
      setBusy(false);
    }
  }

  async function resumeCreation(digest: string) {
    if (!account || !digest || busy) return;
    setBusy(true);
    setError('');
    try {
      await resolveCreatedManager(digest);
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

  async function registerManager(managerId: string) {
    if (!account || !managerId || busy || unresolved) return;
    setBusy(true);
    setError('');
    try {
      const existing = await listSubaccounts(client, account.address);
      if (existing.some((manager) => manager.id === managerId)) {
        await clearRegistrationRecovery(managerId);
        setStatus(`BalanceManager ${managerId} đã đăng ký on-chain; không gửi giao dịch trùng.`);
        return;
      }
      if (!registrationVerifiedAbsent) {
        throw new Error('Kiểm tra trạng thái đăng ký trên chain trước khi ký giao dịch này.');
      }
      setRegistrationVerifiedAbsent(false);
      const registration = await prepareSubaccountRegistration(client, account.address, managerId);
      const registered = await execute(registration, 'register', { managerId });
      if (!registered.confirmed) return;
      const registeredManagers = await listSubaccounts(client, account.address);
      if (registeredManagers.some((manager) => manager.id === managerId)) {
        await clearRegistrationRecovery(managerId);
        setStatus(`Đã đăng ký BalanceManager ${managerId}. Digest: ${registered.digest}`);
      } else {
        setRegistrationVerifiedAbsent(false);
        setStatus(
          `Giao dịch đăng ký đã xác nhận · ${registered.digest}. Đang chờ danh sách on-chain cập nhật.`,
        );
      }
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không đăng ký được BalanceManager.');
    } finally {
      setBusy(false);
    }
  }

  async function clearRegistrationRecovery(managerId: string) {
    if (!account) return;
    const creation = readHistory(account.address).find(
      (record) => record.action === `${ACTION_PREFIX}create` && record.managerId === managerId,
    );
    if (creation) saveRecord({ ...creation, status: 'confirmed', recovery: undefined, managerId });
    setRegistrationReviewId('');
    setRegistrationVerifiedAbsent(false);
    setRegistrationDismissed(false);
  }

  async function verifyRegistration(managerId: string) {
    if (!account || busy) return;
    setBusy(true);
    setError('');
    try {
      const registered = await listSubaccounts(client, account.address);
      if (registered.some((manager) => manager.id === managerId)) {
        await clearRegistrationRecovery(managerId);
        setStatus(`Đã xác minh BalanceManager ${managerId} đã đăng ký on-chain.`);
      } else {
        setRegistrationVerifiedAbsent(true);
        setStatus(
          'Chưa thấy BalanceManager trong danh sách đăng ký on-chain. Có thể xem lại và thử đăng ký sau.',
        );
      }
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Không xác minh được trạng thái đăng ký.',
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
    if (!review || !account || busy || unresolved) return;
    setBusy(true);
    setError('');
    try {
      setReview(undefined);
      const outcome = await execute(review.prepared.transaction, review.operation, {
        managerId: review.prepared.managerId,
      });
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

  async function checkTransaction(target: SubaccountRecord) {
    if (!target.digest || busy || !account) return;
    setBusy(true);
    setError('');
    try {
      const result = await client.core.getTransaction({
        digest: target.digest,
        include: { effects: true, objectTypes: true },
      });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome || outcome.digest !== target.digest)
        throw new Error('Không tìm thấy digest trên Sui Testnet.');
      const latest =
        readHistory(target.owner).find((record) => record.digest === target.digest) ?? target;
      if (isFinalTransactionStatus(latest.status)) return;
      const failed =
        Boolean(result.FailedTransaction) || result.Transaction?.effects?.status.success === false;
      saveRecord({ ...latest, status: failed ? 'failed' : 'confirmed' });
      if (failed) setError('Giao dịch thất bại on-chain.');
      else if (latest.action === `${ACTION_PREFIX}create`)
        await resolveCreatedManager(target.digest);
      else if (latest.action === `${ACTION_PREFIX}register` && latest.managerId) {
        const registeredManagers = await listSubaccounts(client, account.address);
        if (registeredManagers.some((manager) => manager.id === latest.managerId)) {
          await clearRegistrationRecovery(latest.managerId);
          setStatus(`Đã xác minh đăng ký BalanceManager · ${target.digest}`);
        } else {
          setRegistrationVerifiedAbsent(false);
          setStatus(`Giao dịch đã xác nhận · ${target.digest}. Danh sách on-chain chưa cập nhật.`);
        }
        await refresh();
      } else setStatus(`Đã xác nhận giao dịch · ${target.digest}`);
    } catch (caught) {
      const latest =
        readHistory(target.owner).find((record) => record.digest === target.digest) ?? target;
      if (latest.status !== 'superseded') saveRecord({ ...latest, status: 'unknown' });
      setError(
        caught instanceof Error
          ? `${caught.message} Digest vẫn được giữ để tra cứu lại.`
          : 'Chưa xác minh được giao dịch. Digest vẫn được giữ để tra cứu lại.',
      );
    } finally {
      setBusy(false);
    }
  }

  function continueAnyway(target: SubaccountRecord) {
    if (!['awaiting-signature', 'unknown'].includes(target.status)) return;
    if (
      window.confirm(
        'Giao dịch cũ vẫn có thể hoàn tất trên Sui. Tiếp tục có nguy cơ gửi trùng; digest và lịch sử cũ vẫn được giữ.',
      )
    )
      saveRecord({ ...target, status: 'superseded' });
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
      {!storageAvailable && (
        <p role="alert" className={styles.error}>
          Bộ nhớ trình duyệt không khả dụng. Digest vẫn giữ trong phiên này nhưng có thể mất sau khi
          tải lại.
        </p>
      )}
      {history.length > 0 && (
        <section className={styles.panel} aria-label="Lịch sử giao dịch tài khoản phụ">
          <h3>Lịch sử giao dịch · {history.length}</h3>
          <ul>
            {[...history].reverse().map((item, index) => (
              <li key={`${item.digest ?? 'pending'}:${item.action}:${index}`}>
                {item.action?.replace(ACTION_PREFIX, '')} · {labels[item.status]} ·{' '}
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
                {item.digest &&
                  ['awaiting-signature', 'submitted', 'unknown', 'superseded'].includes(
                    item.status,
                  ) && (
                    <button
                      type="button"
                      onClick={() => void checkTransaction(item)}
                      disabled={busy}
                    >
                      Kiểm tra
                    </button>
                  )}
                {['awaiting-signature', 'unknown'].includes(item.status) && (
                  <button type="button" onClick={() => continueAnyway(item)} disabled={busy}>
                    Tiếp tục dù có nguy cơ gửi trùng
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {pendingCreation?.digest && (
        <aside className={styles.review} aria-label="Khôi phục BalanceManager đang tạo">
          <h3>Đọc kết quả tạo BalanceManager</h3>
          <p>Đọc receipt bằng digest này. Không gửi lại giao dịch tạo.</p>
          <code>{pendingCreation.digest}</code>
          <button
            type="button"
            onClick={() => void resumeCreation(pendingCreation.digest!)}
            disabled={busy}
          >
            Kiểm tra kết quả tạo
          </button>
        </aside>
      )}
      {registrationTarget && (
        <aside className={styles.review} aria-label="Xem lại đăng ký BalanceManager">
          <h3>Xem lại đăng ký BalanceManager</h3>
          <p>BalanceManager đã được tạo. Đăng ký là giao dịch riêng và cần một lần ký mới.</p>
          <code>{registrationTarget}</code>
          <button
            type="button"
            onClick={() => void verifyRegistration(registrationTarget)}
            disabled={busy}
          >
            Kiểm tra trạng thái đăng ký on-chain
          </button>
          {registrationVerifiedAbsent && (
            <button
              type="button"
              onClick={() => void registerManager(registrationTarget)}
              disabled={busy || unresolved}
            >
              Ký và gửi giao dịch đăng ký
            </button>
          )}
          <button
            type="button"
            className={styles.cancel}
            onClick={() => {
              setRegistrationReviewId('');
              setRegistrationDismissed(true);
            }}
            disabled={busy}
          >
            Để sau
          </button>
        </aside>
      )}
      {loading ? (
        <p role="status">Đang xác minh BalanceManager và số dư on-chain…</p>
      ) : managers.length === 0 ? (
        <div className={styles.empty}>
          <p>Ví này chưa có BalanceManager đã đăng ký.</p>
          <button type="button" onClick={() => setCreateReview(true)} disabled={busy || unresolved}>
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
              <button
                type="button"
                onClick={() => void prepare()}
                disabled={busy || unresolved || !amount}
              >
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
            Tạo một BalanceManager trống trên Sui Testnet. Sau khi xác nhận và đọc được ID on-chain,
            bạn có thể xem lại giao dịch đăng ký riêng.
          </p>
          <p>Đối tượng được quản lý bởi địa chỉ ví hiện tại. Cần một ít SUI cho phí mạng.</p>
          <button type="button" onClick={() => void createManager()} disabled={busy || unresolved}>
            Ký và gửi giao dịch tạo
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
