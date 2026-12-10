'use client';
import { useRef, useState } from 'react';
import { referralsSchema } from '@whaledex/shared';
import { useSandbox } from '../lib/use-sandbox';
import styles from './referrals-demo.module.css';

export function ReferralsDemo() {
  const { data, pending, error, request } = useSandbox('demo/referrals', referralsSchema);
  const [tab, setTab] = useState<'codes' | 'rewards'>('codes');
  const [action, setAction] = useState<'apply' | 'create'>();
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const claimKey = useRef<string | undefined>(undefined);
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Giới thiệu</h1>
          <p>
            Mã và thưởng sandbox được lưu theo phiên trình duyệt. Không chuyển token thật. Mã mẫu để
            thử: SUI-DEMO.
          </p>
        </div>
        <div className={styles.actions} aria-label="Thao tác giới thiệu">
          <button
            disabled={pending || !data?.available}
            onClick={async () => {
              claimKey.current ??= crypto.randomUUID();
              const result = await request('/claim', { idempotencyKey: claimKey.current });
              if (result) {
                claimKey.current = undefined;
                setTab('rewards');
                setNotice('Đã ghi nhận thưởng sandbox. Không chuyển token thật.');
              }
            }}
          >
            Nhận thưởng
          </button>
          <button
            disabled={pending || !!data?.appliedCode}
            onClick={() => {
              setAction('apply');
              setInput('');
            }}
          >
            Nhập mã
          </button>
          <button
            disabled={pending}
            onClick={() => {
              setAction('create');
              setInput('');
            }}
          >
            Tạo mã
          </button>
        </div>
      </header>
      {pending && <p role="status">Đang tải dữ liệu giới thiệu…</p>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => void request()}>Tải lại</button>
        </p>
      )}
      <dl className={styles.metrics}>
        <div>
          <dt>Người được giới thiệu</dt>
          <dd>{data?.codes.reduce((sum, code) => sum + code.referrals, 0) ?? 'Chưa tải'}</dd>
        </div>
        <div>
          <dt>Thưởng đã nhận</dt>
          <dd>{data ? `${data.claimed} DBUSDC mô phỏng` : 'Chưa tải'}</dd>
        </div>
        <div>
          <dt>Thưởng khả dụng</dt>
          <dd>{data ? `${data.available} DBUSDC mô phỏng` : 'Chưa tải'}</dd>
        </div>
      </dl>
      {data?.appliedCode && <p>Đã áp dụng: {data.appliedCode}</p>}
      {action && (
        <form
          className={styles.form}
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await request('/' + action, { code: input.trim().toUpperCase() });
            if (result) {
              setNotice(action === 'create' ? 'Đã lưu mã sandbox.' : 'Đã áp dụng mã sandbox.');
              setAction(undefined);
            }
          }}
        >
          <label>
            {action === 'apply' ? 'Mã mời của bạn bè' : 'Tên mã mới'}
            <input
              required
              pattern="[A-Za-z0-9-]{4,16}"
              maxLength={16}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
          <button className={styles.primary} disabled={pending} type="submit">
            {action === 'apply' ? 'Áp dụng mã' : 'Lưu mã'}
          </button>
          <button type="button" onClick={() => setAction(undefined)}>
            Hủy
          </button>
        </form>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <section className={styles.panel} aria-label="Dữ liệu giới thiệu">
        <div className={styles.tabs} role="group" aria-label="Nội dung giới thiệu">
          <button aria-pressed={tab === 'codes'} onClick={() => setTab('codes')}>
            Mã giới thiệu
          </button>
          <button aria-pressed={tab === 'rewards'} onClick={() => setTab('rewards')}>
            Lịch sử thưởng
          </button>
        </div>
        {tab === 'codes' ? (
          data?.codes.length ? (
            <table aria-label="Các mã giới thiệu">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Người tham gia</th>
                  <th>Thưởng mô phỏng</th>
                </tr>
              </thead>
              <tbody>
                {data.codes.map((code) => (
                  <tr key={code.code}>
                    <th>{code.code}</th>
                    <td>{code.referrals}</td>
                    <td>{code.rewards} DBUSDC</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={styles.empty}>
              Chưa có mã. Tạo mã để thử giới thiệu giữa hai phiên trình duyệt.
            </p>
          )
        ) : (
          <p>Tổng thưởng sandbox đã nhận: {data?.claimed ?? 'Chưa tải'} DBUSDC.</p>
        )}
      </section>
    </div>
  );
}
