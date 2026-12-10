'use client';

import { useEffect, useRef, useState } from 'react';
import { accountDemoRequest } from '../lib/account-demo-client';
import styles from './staking-demo.module.css';

const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const tokens = (amount: number) => format.format(amount / 100);

const defaultValidators = [
  { name: 'Validator A', stake: 4_500_000, uptime: '99,98%', apr: '2,91%', commission: '2%' },
  { name: 'Validator B', stake: 3_100_000, uptime: '99,91%', apr: '2,85%', commission: '3%' },
];
const tabs = ['Validator', 'Phần thưởng', 'Lịch sử staking'] as const;
type Entry = { name: string; action: string; amount: number };

export function StakingDemo() {
  const [validators, setValidators] = useState(defaultValidators);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const pending = useRef<{ fingerprint: string; id: string } | null>(null);

  const [tab, setTab] = useState<(typeof tabs)[number]>('Validator');
  const [stakes, setStakes] = useState([1200, 0]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selected, setSelected] = useState(0);
  const [withdraw, setWithdraw] = useState(false);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all([
      accountDemoRequest('staking/validators').then((r) => r.json()),
      accountDemoRequest('staking/positions').then((r) => r.json()),
    ])
      .then(([catalog, position]) => {
        if (active) {
          setValidators(catalog.validators);
          setStakes(position.stakes);
          setEntries(position.entries);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setError('Không tải được staking demo.');
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const total = stakes.reduce((sum, value) => sum + value, 0);
  const available = 11200 - total;
  const limit = withdraw ? stakes[selected]! : available;
  const amount = /^\d+(?:[.,]\d{1,2})?$/.test(input.trim())
    ? Math.round(Number(input.trim().replace(',', '.')) * 100)
    : 0;
  const valid = amount > 0 && amount <= limit;
  const action = withdraw ? 'Hủy ủy quyền' : 'Ủy quyền';

  if (!loaded)
    return (
      <p role={error ? 'alert' : 'status'}>
        {error || 'Đang tải staking demo…'}
        {error && <button onClick={() => setRetry((n) => n + 1)}>Thử lại</button>}
      </p>
    );
  return (
    <div className={styles.root}>
      {error && <p role="alert">{error}</p>}
      <div className={styles.overview}>
        <div className={styles.highlights}>
          <div>
            <span>Tổng stake mẫu</span>
            <strong>{tokens(validators.reduce((sum, row) => sum + row.stake, total))} SUI</strong>
          </div>
          <div>
            <span>Bạn đã ủy quyền</span>
            <strong>{tokens(total)} SUI</strong>
          </div>
        </div>
        <section className={styles.balance} aria-labelledby="staking-balance">
          <h2 id="staking-balance">Số dư staking</h2>
          <dl>
            <div>
              <dt>Khả dụng để ủy quyền</dt>
              <dd>{tokens(available)} SUI</dd>
            </div>
            <div>
              <dt>Đang ủy quyền</dt>
              <dd>{tokens(total)} SUI</dd>
            </div>
          </dl>
          <p>Phiên demo hoàn lại SUI vào số dư khả dụng ngay khi hủy ủy quyền.</p>
        </section>
      </div>
      <section className={styles.panel} aria-label="Hoạt động staking">
        <div className={styles.tabs} role="group" aria-label="Dữ liệu staking">
          {tabs.map((name) => (
            <button key={name} aria-pressed={name === tab} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
        </div>
        {tab === 'Validator' && (
          <>
            <div className={styles.table}>
              <table aria-label="Hiệu suất validator mẫu">
                <thead>
                  <tr>
                    {[
                      'Validator',
                      'Tổng stake',
                      'Stake của bạn',
                      'Uptime 7 ngày',
                      'APR mẫu',
                      'Hoa hồng',
                    ].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {validators.map((row, index) => (
                    <tr key={row.name}>
                      <th scope="row">
                        <button
                          aria-pressed={selected === index}
                          onClick={() => {
                            setSelected(index);
                            setInput('');
                          }}
                        >
                          {row.name}
                        </button>
                      </th>
                      <td>{tokens(row.stake + stakes[index]!)} SUI</td>
                      <td>{tokens(stakes[index]!)} SUI</td>
                      <td>{row.uptime}</td>
                      <td>{row.apr}</td>
                      <td>{row.commission}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <form
              className={styles.ticket}
              onSubmit={async (event) => {
                event.preventDefault();
                if (!valid || busy) return;
                setBusy(true);
                setError('');
                const name = validators[selected]!.name;
                const body = {
                  validator: selected === 0 ? 'validator-a' : 'validator-b',
                  action: withdraw ? 'withdraw' : 'delegate',
                  amount,
                };
                const fingerprint = JSON.stringify(body);
                if (pending.current?.fingerprint !== fingerprint)
                  pending.current = { fingerprint, id: crypto.randomUUID() };
                try {
                  await accountDemoRequest('staking/operations', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...body, requestId: pending.current.id }),
                  });
                  const response = await accountDemoRequest('staking/positions');
                  const position = await response.json();
                  setStakes(position.stakes);
                  setEntries(position.entries);
                  pending.current = null;
                  setNotice(
                    'Đã mô phỏng ' +
                      action.toLocaleLowerCase('vi') +
                      ' ' +
                      tokens(amount) +
                      ' SUI tại ' +
                      name +
                      '.',
                  );
                  setInput('');
                } catch {
                  setError('Chưa xác nhận được staking demo. Thử lại cùng yêu cầu.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <h2>{validators[selected]!.name}</h2>
              <label>
                Thao tác
                <select
                  value={withdraw ? 'withdraw' : 'stake'}
                  onChange={(event) => {
                    setWithdraw(event.target.value === 'withdraw');
                    setInput('');
                  }}
                >
                  <option value="stake">Ủy quyền</option>
                  <option value="withdraw">Hủy ủy quyền</option>
                </select>
              </label>
              <label>
                Số lượng SUI
                <input
                  inputMode="decimal"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  aria-describedby="staking-limit"
                />
              </label>
              <button
                type="button"
                className={styles.max}
                onClick={() => setInput(String(limit / 100))}
              >
                Tối đa
              </button>
              <button className={styles.confirm} disabled={!valid || busy}>
                Xác nhận mô phỏng
              </button>
              <p id="staking-limit">
                Khả dụng {tokens(limit)} SUI
                {input && !valid
                  ? ' · Nhập số dương có tối đa hai chữ số thập phân trong hạn mức.'
                  : ''}
              </p>
            </form>
          </>
        )}
        {tab === 'Phần thưởng' && (
          <div className={styles.table}>
            <table>
              <caption>Phần thưởng đã ghi nhận trong kỳ mẫu</caption>
              <thead>
                <tr>
                  <th>Kỳ</th>
                  <th>Validator</th>
                  <th>Phần thưởng</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Kỳ trước</td>
                  <td>Validator A</td>
                  <td>0,02 SUI</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {tab === 'Lịch sử staking' &&
          (entries.length ? (
            <div className={styles.table}>
              <table>
                <thead>
                  <tr>
                    <th>Thao tác</th>
                    <th>Validator</th>
                    <th>Số lượng</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, index) => (
                    <tr key={entries.length - index}>
                      <td>{entry.action}</td>
                      <td>{entry.name}</td>
                      <td>{tokens(entry.amount)} SUI</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.empty}>Chưa có thao tác trong phiên demo.</p>
          ))}
      </section>
      <p role="status">{notice}</p>
    </div>
  );
}
