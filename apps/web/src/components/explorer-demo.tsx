'use client';
import { useEffect, useState } from 'react';
import { explorerCheckpointsResponseSchema, explorerCheckpointSchema } from '@whaledex/shared';
import type { z } from 'zod';
import styles from './more-demo.module.css';
type Checkpoint = z.infer<typeof explorerCheckpointSchema>;
export function ExplorerDemo() {
  const [query, setQuery] = useState('');
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [status, setStatus] = useState('Đang tải checkpoint Testnet…');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setStatus('Đang tải checkpoint Testnet…');
    void fetch(`/api/explorer${search ? `?checkpoint=${encodeURIComponent(search)}` : ''}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const body: unknown = await response.json();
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
  }, [search]);
  return (
    <div className={styles.page}>
      <form
        className={styles.toolbar}
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(query.trim());
        }}
      >
        <input
          aria-label="Số checkpoint Testnet"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          pattern="[0-9]{1,20}"
          placeholder="Số checkpoint"
        />
        <button type="submit">Tra cứu</button>
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setSearch('');
          }}
        >
          Checkpoint gần đây
        </button>
        <a href="https://suiscan.xyz/testnet/home">Mở Sui Explorer Testnet</a>
      </form>
      <p role="status">{status}</p>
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
