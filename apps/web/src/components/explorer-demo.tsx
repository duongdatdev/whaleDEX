'use client';
import { useEffect, useState } from 'react';
import {
  explorerCheckpointsResponseSchema,
  explorerCheckpointSchema,
  explorerTransactionSchema,
  explorerWalletSchema,
} from '@whaledex/shared';
import type { z } from 'zod';
import styles from './more-demo.module.css';
type Checkpoint = z.infer<typeof explorerCheckpointSchema>;
export function ExplorerDemo() {
  const [query, setQuery] = useState('');
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [status, setStatus] = useState('Đang tải checkpoint Testnet…');
  const [search, setSearch] = useState('');
  const [transaction, setTransaction] = useState<z.infer<typeof explorerTransactionSchema>>();
  const [wallet, setWallet] = useState<z.infer<typeof explorerWalletSchema>>();
  const [revision, setRevision] = useState(0);
  function lookup(value: string) {
    setSearch(value);
    setTransaction(undefined);
    setWallet(undefined);
    setCheckpoints([]);
    setStatus('Đang tải dữ liệu Testnet…');
    setRevision(revision + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/explorer${search ? `?q=${encodeURIComponent(search)}` : ''}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const body: unknown = await response.json();
        if (controller.signal.aborted) return;
        if (search && typeof body === 'object' && body !== null && 'transaction' in body) {
          setTransaction(explorerTransactionSchema.parse(body.transaction));
          setCheckpoints([]);
          setStatus('');
          return;
        }
        if (search && typeof body === 'object' && body !== null && 'wallet' in body) {
          setWallet(explorerWalletSchema.parse(body.wallet));
          setCheckpoints([]);
          setStatus('');
          return;
        }
        const rows = search
          ? [explorerCheckpointSchema.parse((body as { checkpoint: unknown }).checkpoint)]
          : explorerCheckpointsResponseSchema.parse(body).checkpoints;
        if (!controller.signal.aborted) {
          setCheckpoints(rows);
          setStatus(rows.length ? '' : 'Chưa có checkpoint.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCheckpoints([]);
          setStatus('Chưa đọc được checkpoint Testnet. Thử tra cứu lại.');
        }
      });
    return () => controller.abort();
  }, [search, revision]);
  return (
    <div className={styles.page}>
      <form
        className={styles.toolbar}
        onSubmit={(event) => {
          event.preventDefault();
          lookup(query.trim());
        }}
      >
        <input
          aria-label="Checkpoint, digest giao dịch hoặc địa chỉ ví Testnet"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Checkpoint, digest hoặc địa chỉ ví đầy đủ"
        />
        <button type="submit">Tra cứu</button>
        <button
          type="button"
          onClick={() => {
            setQuery('');
            lookup('');
          }}
        >
          Checkpoint gần đây
        </button>
        <a href="https://suiscan.xyz/testnet/home">Mở Sui Explorer Testnet</a>
      </form>
      <p role="status">{status}</p>
      {transaction && (
        <section className={styles.panel}>
          <h2>Giao dịch Testnet</h2>
          <dl>
            <dt>Digest</dt>
            <dd>{transaction.digest}</dd>
            <dt>Kết quả</dt>
            <dd>{transaction.status}</dd>
            <dt>Checkpoint</dt>
            <dd>{transaction.checkpoint ?? 'Chưa rõ'}</dd>
            <dt>Người gửi</dt>
            <dd>{transaction.sender ?? 'Chưa rõ'}</dd>
          </dl>
        </section>
      )}
      {wallet && (
        <section className={styles.panel}>
          <h2>Số dư ví Testnet</h2>
          <p>{wallet.address}</p>
          <p>
            Chỉ số dư coin, đơn vị nhỏ nhất. Tối đa 20 loại coin. Không bao gồm lịch sử ví hoặc số
            dư BalanceManager.
          </p>
          <ul>
            {wallet.balances.map((balance) => (
              <li key={balance.coinType}>
                {balance.coinType}: {balance.balance}
              </li>
            ))}
          </ul>
          {!wallet.balances.length && <p>Không có số dư coin.</p>}
          {wallet.hasMore && <p>Còn số dư khác, xem Sui Explorer.</p>}
        </section>
      )}
      <section className={styles.panel}>
        <h2>Checkpoint Sui Testnet</h2>
        <p>
          Chỉ đọc 5 checkpoint gần nhất hoặc một checkpoint theo số. Tối đa 50 digest mỗi
          checkpoint.
        </p>
        {checkpoints.map((checkpoint) => (
          <details key={checkpoint.sequence}>
            <summary>
              #{checkpoint.sequence} · {new Date(checkpoint.time).toLocaleString('vi-VN')}
            </summary>
            <p>{checkpoint.digest}</p>
            <ul>
              {checkpoint.transactions.map((digest) => (
                <li key={digest}>
                  <a href={`https://suiscan.xyz/testnet/tx/${digest}`}>{digest}</a>
                </li>
              ))}
            </ul>
            {checkpoint.truncated && <p>Đã giới hạn 50 giao dịch. Xem đầy đủ trên Sui Explorer.</p>}
          </details>
        ))}
      </section>
    </div>
  );
}
