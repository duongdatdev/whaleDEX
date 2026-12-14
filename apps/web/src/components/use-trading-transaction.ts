'use client';

import { useCurrentAccount, useCurrentClient, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Transaction } from '@mysten/sui/transactions';
import { accountHistoryMarketSchema } from '@whaledex/shared';
import { readSpotFillReceipt, type SpotReceiptKey } from '../lib/spot-fill-receipt';
import {
  isFinalTransactionStatus,
  readTransactionHistory,
  writeTransactionHistory,
  type TransactionHistoryRecord,
} from '../lib/transaction-history';

export type TxRecord = TransactionHistoryRecord & { spotOrder?: SpotReceiptKey };
export const TX_STATUS = {
  'awaiting-signature': 'Đang chờ ký trong ví',
  submitted: 'Đã gửi, đang chờ xác nhận',
  confirmed: 'Đã xác nhận on-chain',
  failed: 'Giao dịch thất bại on-chain',
  rejected: 'Đã từ chối ký',
  unknown: 'Chưa xác định kết quả. Kiểm tra digest trước khi tạo giao dịch mới.',
  superseded: 'Đã chủ động tiếp tục sau cảnh báo; giao dịch cũ vẫn có thể hoàn tất.',
};

function key(tx: TxRecord) {
  return `${tx.network}:${tx.owner.toLowerCase()}:${tx.digest}`;
}

function readTradingHistory() {
  try {
    return (readTransactionHistory(localStorage) as TxRecord[]).filter(
      (record) => record.scope === undefined || record.scope === 'trading',
    );
  } catch {
    return [];
  }
}

function restore(): TxRecord[] {
  try {
    return readTradingHistory().map((data) => {
      const spotOrder = data.spotOrder as Partial<SpotReceiptKey> | undefined;
      const receiptMarket = accountHistoryMarketSchema.optional().safeParse(spotOrder?.market);
      return {
        ...data,
        action: typeof data.action === 'string' ? data.action : undefined,
        spotOrder:
          typeof spotOrder?.manager === 'string' &&
          /^0x[0-9a-f]{64}$/i.test(spotOrder.manager) &&
          typeof spotOrder.clientOrderId === 'string' &&
          /^\d{1,20}$/.test(spotOrder.clientOrderId) &&
          receiptMarket.success
            ? {
                manager: spotOrder.manager,
                clientOrderId: spotOrder.clientOrderId,
                market: receiptMarket.data,
              }
            : undefined,
        status:
          data.status === 'awaiting-signature' || data.status === 'submitted'
            ? 'unknown'
            : data.status,
      } as TxRecord;
    });
  } catch {
    return [];
  }
}

export function useTradingTransaction(onConfirmed: () => void) {
  const client = useCurrentClient();
  const account = useCurrentAccount();
  const kit = useDAppKit();
  const [records, setRecords] = useState<TxRecord[]>(restore);
  const recordsRef = useRef<TxRecord[]>([]);
  const [focusKey, setFocusKey] = useState<string>();
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const executeLock = useRef(false);
  const [receipt, setReceipt] = useState<{
    digest: string;
    value: ReturnType<typeof readSpotFillReceipt>;
  }>();
  const walletRecords = records.filter(
    (tx) =>
      (tx.scope === undefined || tx.scope === 'trading') &&
      tx.owner.toLowerCase() === account?.address.toLowerCase() &&
      tx.network === client.network,
  );
  const historyRecords = account ? walletRecords : records.filter((tx) => tx.network === 'testnet');
  const record =
    walletRecords.find((tx) => key(tx) === focusKey) ??
    [...walletRecords]
      .reverse()
      .find((tx) => ['awaiting-signature', 'submitted', 'unknown'].includes(tx.status)) ??
    walletRecords.at(-1) ??
    (!account ? records.at(-1) : null) ??
    null;
  const currentPending = [...records]
    .reverse()
    .find(
      (tx) =>
        tx.owner.toLowerCase() === account?.address?.toLowerCase() &&
        tx.network === client.network &&
        ['awaiting-signature', 'submitted', 'unknown'].includes(tx.status),
    );
  const unresolved = !!currentPending;
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);
  const receiptDigest = record?.status === 'confirmed' ? record.digest : undefined;
  useEffect(() => {
    if (!record?.spotOrder || !receiptDigest || client.network !== 'testnet') return;
    const spotOrder = record.spotOrder;
    let active = true;
    client.core
      .getTransaction({ digest: receiptDigest, include: { events: true } })
      .then(({ Transaction: tx }) => {
        if (!active || !tx || tx.digest !== receiptDigest) return;
        const value = readSpotFillReceipt(tx.events, spotOrder);
        setReceipt({ digest: receiptDigest, value });
      })
      .catch(() => {
        if (active) setReceipt({ digest: receiptDigest, value: undefined });
      });
    return () => {
      active = false;
    };
  }, [client, receiptDigest, record?.spotOrder]);

  function save(candidate: TxRecord) {
    const stamped = { ...candidate, updatedAt: Date.now() };
    setFocusKey(key(stamped));
    try {
      const latest = readTradingHistory();
      const merged = writeTransactionHistory(localStorage, latest, stamped) as TxRecord[];
      const tradingRecords = merged.filter(
        (record) => record.scope === undefined || record.scope === 'trading',
      );
      recordsRef.current = tradingRecords;
      setRecords(tradingRecords);
    } catch {
      setStorageAvailable(false);
      const current = recordsRef.current.find((tx) => key(tx) === key(stamped));
      const merged = writeTransactionHistoryFallback(recordsRef.current, current, stamped);
      recordsRef.current = merged;
      setRecords(merged);
    }
  }

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (
        event.key !== null &&
        !event.key.startsWith('whaledex:transaction:v2:') &&
        event.key !== 'whaledex:testnet:last-swap'
      )
        return;
      try {
        const latest = readTradingHistory();
        recordsRef.current = latest;
        setRecords(latest);
      } catch {
        setStorageAvailable(false);
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function currentRecord(tx: TxRecord) {
    return recordsRef.current.find((candidate) => key(candidate) === key(tx)) ?? tx;
  }

  async function check(tx: TxRecord) {
    setChecking(true);
    const target = currentRecord(tx);
    try {
      const response = await fetch(
        '/api/transaction-status/' + target.digest + '?owner=' + encodeURIComponent(target.owner),
        { cache: 'no-store', signal: AbortSignal.timeout(15000) },
      );
      if (!response.ok) throw new Error('Transaction source unavailable');
      const result: { digest?: string; owner?: string; network?: string; status?: string } =
        await response.json();
      if (
        result.digest !== target.digest ||
        result.owner !== target.owner ||
        result.network !== target.network ||
        !['confirmed', 'failed'].includes(result.status ?? '')
      )
        throw new Error('Invalid transaction response');
      const latest = currentRecord(target);
      if (isFinalTransactionStatus(latest.status)) return;
      save({ ...latest, status: result.status as 'confirmed' | 'failed' });
      if (result.status === 'confirmed') onConfirmed();
    } catch {
      const latest = currentRecord(target);
      if (!isFinalTransactionStatus(latest.status)) save({ ...latest, status: 'unknown' });
    } finally {
      setChecking(false);
    }
  }

  const recover = useEffectEvent(() => {
    if (
      currentPending &&
      client.network === 'testnet' &&
      ['unknown', 'submitted', 'awaiting-signature'].includes(currentPending.status)
    )
      void check(currentPending);
  });
  useEffect(() => {
    const timer = setTimeout(() => recover(), 0);
    return () => clearTimeout(timer);
  }, [account?.address, client.network]);

  async function execute(prepared: {
    transaction: Transaction;
    digest: string;
    owner: string;
    expiresAt: number;
    action: string;
    spotOrder?: SpotReceiptKey;
  }) {
    if (executeLock.current || busy || unresolved) return;
    executeLock.current = true;
    const run = async () => {
      if (busy || unresolved) return;
      const active = kit.stores.$connection.get().account;
      if (
        !active ||
        active.address !== prepared.owner ||
        !active.chains.includes('sui:testnet') ||
        kit.stores.$currentNetwork.get() !== 'testnet' ||
        client.network !== 'testnet'
      )
        throw new Error('Tài khoản hoặc mạng đã đổi. Xem lại giao dịch mới.');
      if (Date.now() >= prepared.expiresAt)
        throw new Error('Quote hoặc bản xem lại hết hạn. Chuẩn bị giao dịch mới.');
      let previous: TxRecord[] = recordsRef.current;
      try {
        previous = readTransactionHistory(localStorage) as TxRecord[];
      } catch {
        setStorageAvailable(false);
      }
      const pending = previous.find(
        (tx) =>
          tx.owner === active.address &&
          (tx.scope === undefined || tx.scope === 'trading') &&
          tx.network === 'testnet' &&
          ['awaiting-signature', 'submitted', 'unknown'].includes(tx.status),
      );
      if (pending)
        throw new Error('Đã có giao dịch chưa rõ kết quả cho ví này. Kiểm tra trước khi tiếp tục.');
      setBusy(true);
      let submitted: TxRecord | undefined;
      try {
        submitted = {
          network: 'testnet',
          scope: 'trading',
          digest: prepared.digest,
          owner: active.address,
          action: prepared.action,
          spotOrder: prepared.spotOrder,
          status: 'awaiting-signature',
          updatedAt: Date.now(),
        };
        save(submitted);
        const result = await kit.signAndExecuteTransaction({
          transaction: prepared.transaction,
          account: active,
          network: 'testnet',
        });
        const tx = result.Transaction ?? result.FailedTransaction;
        if (!tx || !tx.digest) throw new Error('Incomplete transaction response');
        if (tx.digest !== submitted.digest) {
          save({
            ...submitted,
            status: 'superseded',
            action: `${submitted.action} · Digest ban đầu`,
          });
        }
        submitted = { ...submitted, digest: tx.digest, status: 'submitted' };
        save(submitted);
        await check(submitted);
      } catch (error) {
        if (!submitted) throw error;
        const rejected =
          typeof error === 'object' && error !== null && 'code' in error && error.code === 4001;
        save({ ...submitted, status: rejected ? 'rejected' : 'unknown' });
      } finally {
        setBusy(false);
      }
    };

    const walletLock = `whaledex:sign:${prepared.owner.toLowerCase()}:testnet`;
    setBusy(true);
    try {
      const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
      if (locks) {
        await locks.request(walletLock, { mode: 'exclusive', ifAvailable: true }, async (lock) => {
          if (!lock)
            throw new Error(
              'Một thẻ khác đang gửi giao dịch cho ví này. Kiểm tra lịch sử rồi thử lại.',
            );
          await run();
        });
      } else {
        const leaseKey = `${walletLock}:lease`;
        const leaseId = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
        let leaseAcquired = false;
        try {
          const activeLease = JSON.parse(localStorage.getItem(leaseKey) ?? 'null') as {
            id?: string;
            expiresAt?: number;
          } | null;
          if (activeLease && (activeLease.expiresAt ?? 0) > Date.now())
            throw new Error(
              'Một thẻ khác đang gửi giao dịch cho ví này. Kiểm tra lịch sử rồi thử lại.',
            );
          localStorage.setItem(
            leaseKey,
            JSON.stringify({ id: leaseId, expiresAt: Date.now() + 120_000 }),
          );
          if (
            (JSON.parse(localStorage.getItem(leaseKey) ?? 'null') as { id?: string }).id !== leaseId
          )
            throw new Error(
              'Một thẻ khác đang gửi giao dịch cho ví này. Kiểm tra lịch sử rồi thử lại.',
            );
          leaseAcquired = true;
        } catch (error) {
          if (error instanceof Error && error.message.startsWith('Một thẻ khác')) throw error;
          setStorageAvailable(false);
        }
        try {
          await run();
        } finally {
          if (leaseAcquired) {
            try {
              const lease = JSON.parse(localStorage.getItem(leaseKey) ?? 'null') as {
                id?: string;
              } | null;
              if (lease?.id === leaseId) localStorage.removeItem(leaseKey);
            } catch {
              setStorageAvailable(false);
            }
          }
        }
      }
    } finally {
      executeLock.current = false;
      setBusy(false);
    }
  }

  function continueAnyway(tx: TxRecord) {
    const latest = currentRecord(tx);
    if (latest.status !== 'unknown') return;
    save({ ...latest, status: 'superseded' });
  }

  return {
    record,
    records: historyRecords,
    busy,
    checking,
    unresolved,
    storageAvailable,
    execute,
    check,
    continueAnyway,
    fillReceipt: receipt?.digest === receiptDigest ? receipt?.value : undefined,
  };
}

function writeTransactionHistoryFallback(
  records: TxRecord[],
  current: TxRecord | undefined,
  candidate: TxRecord,
): TxRecord[] {
  if (
    current &&
    (isFinalTransactionStatus(current.status) || current.status === 'superseded') &&
    !isFinalTransactionStatus(candidate.status)
  )
    return records;
  const next = current ? { ...current, ...candidate } : candidate;
  return records.some((record) => key(record) === key(candidate))
    ? records.map((record) => (key(record) === key(candidate) ? next : record))
    : [...records, next].sort((a, b) => a.updatedAt - b.updatedAt);
}

export type TradingTransaction = ReturnType<typeof useTradingTransaction>;
