'use client';

import { useState } from 'react';
import styles from './referrals-demo.module.css';

const sampleCodes = [
  { code: 'WHALE-DEMO', referrals: 3, rewards: 12 },
  { code: 'SPOT-DEMO', referrals: 1, rewards: 4 },
];
const inviteCode = 'SUI-DEMO';
const totalRewards = sampleCodes.reduce((total, row) => total + row.rewards, 0);

export function ReferralsDemo() {
  const [tab, setTab] = useState<'codes' | 'rewards'>('codes');
  const [action, setAction] = useState<'apply' | 'create'>();
  const [input, setInput] = useState('');
  const [applied, setApplied] = useState(false);
  const [created, setCreated] = useState<string[]>([]);
  const [claimed, setClaimed] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const codes = [...sampleCodes, ...created.map((code) => ({ code, referrals: 0, rewards: 0 }))];

  function open(next: 'apply' | 'create') {
    setAction(next);
    setInput('');
    setError('');
    setNotice('');
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Giới thiệu</h1>
          <p>Quản lý mã mời và nhận phần thưởng giới thiệu trong phiên demo.</p>
        </div>
        <div className={styles.actions} aria-label="Thao tác giới thiệu">
          <button disabled={applied} onClick={() => open('apply')}>
            Nhập mã
          </button>
          <button onClick={() => open('create')}>Tạo mã</button>
          <button
            className={styles.primary}
            disabled={claimed}
            onClick={() => {
              setClaimed(true);
              setAction(undefined);
              setTab('rewards');
              setNotice(`Đã nhận ${totalRewards} DBUSDC mô phỏng.`);
            }}
          >
            Nhận thưởng
          </button>
        </div>
      </header>
      <dl className={styles.metrics}>
        <div>
          <dt>Người được giới thiệu</dt>
          <dd>{sampleCodes.reduce((total, row) => total + row.referrals, 0)}</dd>
        </div>
        <div>
          <dt>Thưởng tích lũy</dt>
          <dd>{totalRewards} DBUSDC</dd>
        </div>
        <div>
          <dt>Thưởng khả dụng</dt>
          <dd>{claimed ? 0 : totalRewards} DBUSDC</dd>
        </div>
      </dl>
      {action && (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const code = input.trim().toUpperCase();
            if (action === 'apply') {
              if (code !== inviteCode) {
                setError(`Mã demo chưa hợp lệ. Thử ${inviteCode}.`);
                return;
              }
              setApplied(true);
              setNotice(`Đã áp dụng mã ${code}.`);
            } else {
              if (!/^[A-Z0-9-]{4,16}$/.test(code)) {
                setError('Dùng 4–16 chữ cái, chữ số hoặc dấu gạch ngang.');
                return;
              }
              if (code === inviteCode || codes.some((row) => row.code === code)) {
                setError('Mã này đã có. Chọn mã khác.');
                return;
              }
              setCreated((previous) => [...previous, code]);
              setTab('codes');
              setNotice(`Đã tạo mã ${code}.`);
            }
            setAction(undefined);
          }}
        >
          <label>
            {action === 'apply' ? 'Mã mời của bạn bè' : 'Tên mã mới'}
            <input
              value={input}
              required
              maxLength={16}
              placeholder={action === 'apply' ? inviteCode : 'WHALE-2026'}
              onChange={(event) => {
                setInput(event.target.value);
                setError('');
              }}
            />
          </label>
          <button className={styles.primary} type="submit">
            {action === 'apply' ? 'Áp dụng mã' : 'Lưu mã'}
          </button>
          <button type="button" onClick={() => setAction(undefined)}>
            Hủy
          </button>
          {error && <p role="alert">{error}</p>}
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
          <table aria-label="Các mã giới thiệu">
            <thead>
              <tr>
                <th scope="col">Mã</th>
                <th scope="col">Người tham gia</th>
                <th scope="col">Phần thưởng</th>
              </tr>
            </thead>
            <tbody>
              {codes.map((row) => (
                <tr key={row.code}>
                  <th scope="row">{row.code}</th>
                  <td>{row.referrals}</td>
                  <td>{row.rewards} DBUSDC</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : claimed ? (
          <table aria-label="Các khoản thưởng đã nhận">
            <thead>
              <tr>
                <th scope="col">Kỳ</th>
                <th scope="col">Đã nhận</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Phiên demo này</th>
                <td>{totalRewards} DBUSDC</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <p className={styles.empty}>Chưa nhận phần thưởng trong phiên này.</p>
        )}
      </section>
    </div>
  );
}
