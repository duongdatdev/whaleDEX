'use client';

import { useEffect, useRef, useState } from 'react';
import { accountDemoRequest } from '../lib/account-demo-client';
import styles from './more-demo.module.css';

const initial = [
  { id: 'TK-01', name: 'Chính', balance: 100000 },
  { id: 'TK-02', name: 'Chiến lược A', balance: 25000 },
];
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function SubAccountsDemo() {
  const [accounts, setAccounts] = useState(initial);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const pending = useRef<{ fingerprint: string; id: string } | null>(null);

  const [action, setAction] = useState<'create' | 'transfer'>();
  const [target, setTarget] = useState('TK-02');
  const [direction, setDirection] = useState('out');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    let active = true;
    accountDemoRequest('subaccounts')
      .then((r) => r.json())
      .then((data: { accounts: typeof initial }) => {
        if (active) {
          setAccounts(data.accounts);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setError('Không tải được tài khoản demo.');
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const account = accounts.find((row) => row.id === target) ?? accounts[1]!;
  const main = accounts[0]!;
  const source = direction === 'out' ? main : account;
  const destination = direction === 'out' ? account : main;
  function open(next: 'create' | 'transfer', id = target) {
    setAction(next);
    setTarget(id);
    setDirection('out');
    setValue('');
    setError('');
    setStatus('');
  }
  function table(rows: typeof accounts, title: string, canTransfer = false) {
    return (
      <section className={styles.panel}>
        <h2>{title}</h2>
        <div className={styles.table}>
          <table>
            <thead>
              <tr>
                <th>Tên</th>
                <th>Mã demo</th>
                <th>Số dư Spot</th>
                {canTransfer && <th>Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.name}</th>
                  <td>{row.id}</td>
                  <td>{number.format(row.balance / 100)} DBUSDC</td>
                  {row.id !== main.id && (
                    <td>
                      <button onClick={() => open('transfer', row.id)}>Chuyển số dư</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }
  if (!loaded)
    return (
      <p role={error ? 'alert' : 'status'}>
        {error || 'Đang tải tài khoản demo…'}
        {error && <button onClick={() => setRetry((n) => n + 1)}>Thử lại</button>}
      </p>
    );
  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <button onClick={() => open('create')}>Tạo tài khoản phụ</button>
      </div>
      <div className={styles.grid}>
        {table([main], 'Tài khoản chính')}
        {table(accounts.slice(1), 'Tài khoản phụ', true)}
      </div>
      {action && (
        <form
          className={`${styles.panel} ${styles.form}`}
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            const input = value.trim();
            let amount = 0;
            if (action === 'create') {
              if (
                !input ||
                accounts.some(
                  (row) => row.name.toLocaleLowerCase('vi') === input.toLocaleLowerCase('vi'),
                )
              ) {
                setError('Nhập tên tài khoản mới và chưa được dùng.');
                return;
              }
            } else {
              amount = /^\d+(?:[.,]\d{1,2})?$/.test(input)
                ? Math.round(Number(input.replace(',', '.')) * 100)
                : 0;
              if (!Number.isSafeInteger(amount) || amount <= 0 || amount > source.balance) {
                setError('Nhập số dương trong số dư khả dụng, tối đa hai chữ số thập phân.');
                return;
              }
            }
            setBusy(true);
            setError('');
            try {
              if (action === 'create') {
                const response = await accountDemoRequest('subaccounts', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ name: input }),
                });
                const data = (await response.json()) as { account: (typeof initial)[number] };
                setAccounts((previous) => [...previous, data.account]);
                setStatus('Đã tạo tài khoản ' + input + '.');
              } else {
                const body = { source: source.id, destination: destination.id, amount };
                const fingerprint = JSON.stringify(body);
                if (pending.current?.fingerprint !== fingerprint)
                  pending.current = { fingerprint, id: crypto.randomUUID() };
                const response = await accountDemoRequest('subaccounts/transfers', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...body, requestId: pending.current.id }),
                });
                await response.json();
                const current = await accountDemoRequest('subaccounts');
                const data = (await current.json()) as { accounts: typeof initial };
                setAccounts(data.accounts);
                pending.current = null;
                setStatus(
                  'Đã chuyển ' +
                    number.format(amount / 100) +
                    ' DBUSDC từ ' +
                    source.name +
                    ' sang ' +
                    destination.name +
                    '.',
                );
              }
              setAction(undefined);
            } catch {
              setError('Chưa xác nhận được thao tác demo. Thử lại để kiểm tra cùng yêu cầu.');
            } finally {
              setBusy(false);
            }
          }}
        >
          {action === 'transfer' && (
            <label>
              Chiều chuyển
              <select
                value={direction}
                onChange={(event) => {
                  setDirection(event.target.value);
                  setError('');
                }}
              >
                <option value="out">Chính → {account.name}</option>
                <option value="in">{account.name} → Chính</option>
              </select>
            </label>
          )}
          <label>
            {action === 'create' ? 'Tên tài khoản' : 'Số lượng DBUSDC'}
            <input
              required
              value={value}
              maxLength={32}
              inputMode={action === 'transfer' ? 'decimal' : 'text'}
              onChange={(event) => {
                setValue(event.target.value);
                setError('');
              }}
            />
          </label>
          <button disabled={busy}>
            {action === 'create' ? 'Tạo tài khoản demo' : 'Xác nhận chuyển demo'}
          </button>
          <button type="button" onClick={() => setAction(undefined)}>
            Hủy
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}
