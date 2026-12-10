'use client';

import { useCurrentAccount, useCurrentClient, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Transaction } from '@mysten/sui/transactions';
import { accountHistoryMarketSchema } from '@whaledex/shared';
import { readSpotFillReceipt, type SpotReceiptKey } from '../lib/spot-fill-receipt';

export type TxRecord = {
  digest: string;
  owner: string;
  action?: string;
  spotOrder?: SpotReceiptKey;
  status: 'awaiting-signature' | 'submitted' | 'confirmed' | 'failed' | 'rejected' | 'unknown';
};
const STORAGE_KEY = 'whaledex:testnet:last-swap';
export const TX_STATUS = {
  'awaiting-signature': 'Đang chờ ký trong ví',
  submitted: 'Đã gửi, đang chờ xác nhận',
  confirmed: 'Đã xác nhận on-chain',
  failed: 'Giao dịch thất bại on-chain',
  rejected: 'Đã từ chối ký',
  unknown: 'Chưa xác định kết quả. Kiểm tra digest trước khi tạo giao dịch mới.',
};
function restore(): TxRecord | null {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (
      data &&
      /^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(data.digest) &&
      /^0x[0-9a-f]{64}$/i.test(data.owner)
    ) {
      const receiptMarket = accountHistoryMarketSchema.optional().safeParse(data.spotOrder?.market);
      return {
        digest: data.digest,
        owner: data.owner,
        action: typeof data.action === 'string' ? data.action : undefined,
        spotOrder:
          typeof data.spotOrder?.manager === 'string' &&
          /^0x[0-9a-f]{64}$/i.test(data.spotOrder.manager) &&
          typeof data.spotOrder.clientOrderId === 'string' &&
          /^\d{1,20}$/.test(data.spotOrder.clientOrderId) &&
          receiptMarket.success
            ? {
                manager: data.spotOrder.manager,
                clientOrderId: data.spotOrder.clientOrderId,
                market: receiptMarket.data,
              }
            : undefined,
        status: ['confirmed', 'failed', 'rejected'].includes(data.status) ? data.status : 'unknown',
      };
    }
  } catch {
    /* Storage may be disabled. */
  }
  return null;
}

export function useTradingTransaction(onConfirmed: () => void) {
  const client = useCurrentClient();
  const account = useCurrentAccount();
  const kit = useDAppKit();
  const [record, setRecord] = useState<TxRecord | null>(restore);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [receipt, setReceipt] = useState<{
    digest: string;
    value: ReturnType<typeof readSpotFillReceipt>;
  }>();
  const receiptManager = record?.spotOrder?.manager;
  const receiptOrder = record?.spotOrder?.clientOrderId;
  const receiptMarket = record?.spotOrder?.market;
  const receiptDigest = record?.status === 'confirmed' ? record.digest : undefined;
  useEffect(() => {
    if (!receiptManager || !receiptOrder || !receiptDigest || client.network !== 'testnet') return;
    let active = true;
    client.core
      .getTransaction({ digest: receiptDigest, include: { events: true } })
      .then(({ Transaction: tx }) => {
        if (!active || !tx || tx.digest !== receiptDigest) return;
        const value = readSpotFillReceipt(tx.events, {
          manager: receiptManager,
          clientOrderId: receiptOrder,
          market: receiptMarket,
        });
        setReceipt({ digest: receiptDigest, value });
      })
      .catch(() => {
        if (active) setReceipt({ digest: receiptDigest, value: undefined });
      });
    return () => {
      active = false;
    };
  }, [client, receiptDigest, receiptManager, receiptOrder, receiptMarket]);
  const lock = useRef(false);
  const unresolved =
    !!record && ['awaiting-signature', 'submitted', 'unknown'].includes(record.status);
  function save(next: TxRecord) {
    setRecord(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* Keep the digest visible even without storage. */
    }
  }
  async function check(tx: TxRecord) {
    setChecking(true);
    try {
      const response = await fetch(
        '/api/transaction-status/' + tx.digest + '?owner=' + encodeURIComponent(tx.owner),
        { cache: 'no-store', signal: AbortSignal.timeout(15000) },
      );
      if (!response.ok) throw new Error('Transaction source unavailable');
      const result: { digest?: string; owner?: string; network?: string; status?: string } =
        await response.json();
      if (
        result.digest !== tx.digest ||
        result.owner !== tx.owner ||
        result.network !== 'testnet' ||
        !['confirmed', 'failed'].includes(result.status ?? '')
      )
        throw new Error('Invalid transaction response');
      save({ ...tx, status: result.status === 'confirmed' ? 'confirmed' : 'failed' });
      if (result.status === 'confirmed') onConfirmed();
    } catch {
      save({ ...tx, status: 'unknown' });
    } finally {
      setChecking(false);
    }
  }
  const recover = useEffectEvent(() => {
    if (
      record &&
      record.owner === account?.address &&
      client.network === 'testnet' &&
      ['unknown', 'submitted', 'awaiting-signature'].includes(record.status)
    )
      void check(record);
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
    if (lock.current || unresolved) return;
    lock.current = true;
    setBusy(true);
    let pending: TxRecord | undefined;
    try {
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
      pending = {
        digest: prepared.digest,
        owner: active.address,
        action: prepared.action,
        spotOrder: prepared.spotOrder,
        status: 'awaiting-signature',
      };
      save(pending);
      const result = await kit.signAndExecuteTransaction({
        transaction: prepared.transaction,
        account: active,
        network: 'testnet',
      });
      const tx = result.Transaction ?? result.FailedTransaction;
      pending = { ...pending, digest: tx.digest, status: 'submitted' };
      save(pending);
      await check(pending);
    } catch (error) {
      if (!pending) throw error;
      const rejected =
        typeof error === 'object' && error !== null && 'code' in error && error.code === 4001;
      save({ ...pending, status: rejected ? 'rejected' : 'unknown' });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function forget() {
    setRecord(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* optional storage */
    }
  }
  return {
    record,
    busy,
    checking,
    unresolved,
    execute,
    check,
    forget,
    fillReceipt: receipt?.digest === receiptDigest ? receipt?.value : undefined,
  };
}

export type TradingTransaction = ReturnType<typeof useTradingTransaction>;
