'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  actions,
  available,
  display,
  initialPosition,
  liquidationThreshold,
  loanToValue,
  move,
  suiPrice,
  tokens,
  type Asset,
  type EarnAction,
} from '../lib/earn-demo';
import styles from './earn-demo.module.css';
import { accountDemoRequest } from '../lib/account-demo-client';

function MarketRow({
  asset,
  fields,
  buttons,
}: {
  asset: Asset;
  fields: [string, string][];
  buttons: ReactNode;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <tr>
      <th scope="row">
        <span>{asset}</span>
        <button
          aria-label={`Chi tiết ${asset}`}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {asset} {expanded ? '▴' : '▾'}
        </button>
      </th>
      {fields.map(([name, value]) => (
        <td key={name} data-label={name} data-expanded={expanded}>
          {value}
        </td>
      ))}
      <td className={styles.rowActions}>{buttons}</td>
    </tr>
  );
}

type Entry = { action: EarnAction; asset: Asset; amount: number; time: string };
export function EarnDemo({ description }: { description: string }) {
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const pending = useRef<{ fingerprint: string; id: string } | null>(null);
  const [markets, setMarkets] = useState<
    Array<{ asset: Asset; supplyApy: number; borrowApy?: number }>
  >([]);
  const [position, setPosition] = useState(initialPosition);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tab, setTab] = useState('Cung cấp và vay');
  const [action, setAction] = useState<EarnAction>('Cung cấp');
  const [asset, setAsset] = useState<Asset>('DBUSDC');
  const [quantity, setQuantity] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    Promise.all([
      accountDemoRequest('earn/markets').then((r) => r.json()),
      accountDemoRequest('earn/positions').then((r) => r.json()),
    ])
      .then(([catalog, data]) => {
        if (active) {
          setMarkets(catalog.markets);
          setPosition(data.position);
          setEntries(data.entries);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setError('Không tải được Earn demo.');
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const limit = available(position, action, asset);
  const amount = /^\d+(?:[.,]\d{1,2})?$/.test(quantity)
    ? Math.round(Number(quantity.replace(',', '.')) * 100)
    : 0;
  const valid = amount > 0 && amount <= limit;
  const projected = move(position, action, asset, amount);
  const health = (p: typeof position) =>
    p.debt ? display((p.supplied.SUI * suiPrice * liquidationThreshold) / p.debt) : 'Không có nợ';
  function start(a: EarnAction, coin: Asset, trigger: HTMLButtonElement) {
    setAction(a);
    setAsset(coin);
    setQuantity('');
    setNotice('');
    trigger.closest('main')?.querySelector('dialog')?.showModal();
  }
  function buttons(choices: readonly EarnAction[], coin: Asset) {
    return choices.map((a) => (
      <button key={a} onClick={(event) => start(a, coin, event.currentTarget)}>
        {a}
      </button>
    ));
  }
  const supplyFields = (coin: Asset): [string, string][] => [
    ['LTV', coin === 'SUI' ? display(loanToValue * 100) + '%' : '—'],
    ['APY', display(markets.find((m) => m.asset === coin)?.supplyApy ?? 0) + '%'],
    ['Giá mẫu', coin === 'SUI' ? display(suiPrice) : '1'],
    [
      'Giá thanh lý',
      coin === 'SUI' && position.debt && position.supplied.SUI
        ? display(position.debt / (position.supplied.SUI * liquidationThreshold))
        : '—',
    ],
    ['Bạn cung cấp', tokens(position.supplied[coin])],
    ['Tổng cung cấp', tokens(position.supplied[coin] + (coin === 'SUI' ? 7000000 : 12000000))],
  ];
  const borrowFields: [string, string][] = [
    ['APY', display(markets.find((m) => m.asset === 'DBUSDC')?.borrowApy ?? 0) + '%'],
    ['Giá mẫu', '1'],
    ['Bạn đã vay', tokens(position.debt)],
    ['Tổng đã vay', tokens(4200000 + position.debt)],
  ];
  function heading(fields: [string, string][]) {
    return (
      <thead>
        <tr>
          <th>Tài sản</th>
          {fields.map(([key]) => (
            <th key={key}>{key}</th>
          ))}
          <th>Thao tác</th>
        </tr>
      </thead>
    );
  }
  if (!loaded)
    return (
      <p role={error ? 'alert' : 'status'}>
        {error || 'Đang tải Earn demo…'}
        {error && <button onClick={() => setRetry((n) => n + 1)}>Thử lại</button>}
      </p>
    );
  return (
    <div className={styles.earn}>
      {error && <p role="alert">{error}</p>}
      <header className={styles.heading}>
        <div>
          <h1>Earn</h1>
          <p>{description}</p>
        </div>
        <div className={styles.actions} aria-label="Thao tác Earn">
          {buttons(actions, 'DBUSDC')}
        </div>
      </header>
      <dl className={styles.metrics}>
        {[
          ['Hệ số an toàn', health(position)],
          [
            'Tổng cung cấp',
            tokens(position.supplied.DBUSDC + position.supplied.SUI * suiPrice) + ' DBUSDC',
          ],
          ['Tổng đã vay', tokens(position.debt) + ' DBUSDC'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <section className={styles.panel}>
        <div className={styles.tabs} role="group" aria-label="Dữ liệu Earn">
          {['Cung cấp và vay', 'Tiền lãi', 'Lịch sử Earn'].map((name) => (
            <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
        </div>
        {tab === 'Cung cấp và vay' && (
          <>
            <h2>Cung cấp</h2>
            <table className={styles.market} aria-label="Tài sản cung cấp">
              {heading(supplyFields('SUI'))}
              <tbody>
                {(['SUI', 'DBUSDC'] as const).map((coin) => (
                  <MarketRow
                    key={coin}
                    asset={coin}
                    fields={supplyFields(coin)}
                    buttons={buttons(['Cung cấp', 'Rút'], coin)}
                  />
                ))}
              </tbody>
            </table>
            <h2>Vay</h2>
            <table className={styles.market} aria-label="Thị trường vay">
              {heading(borrowFields)}
              <tbody>
                <MarketRow
                  asset="DBUSDC"
                  fields={borrowFields}
                  buttons={buttons(['Vay', 'Trả nợ'], 'DBUSDC')}
                />
              </tbody>
            </table>
            <p>
              Giá tính bằng DBUSDC. SUI dùng làm tài sản thế chấp, DBUSDC dùng để cung cấp hoặc vay.
            </p>
          </>
        )}
        {tab === 'Tiền lãi' && (
          <>
            <h2>Tiền lãi</h2>
            <table>
              <thead>
                <tr>
                  <th>Kỳ mẫu</th>
                  <th>Tài sản</th>
                  <th>Đã trả</th>
                  <th>Đã nhận</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Kỳ trước</td>
                  <td>DBUSDC</td>
                  <td>0,82</td>
                  <td>1,31</td>
                </tr>
              </tbody>
            </table>
            <p>Khoản lãi đã quyết toán của kỳ mẫu. Phiên demo dùng giá và lãi suất cố định.</p>
          </>
        )}
        {tab === 'Lịch sử Earn' && (
          <>
            <h2>Lịch sử thao tác</h2>
            {entries.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Thao tác</th>
                    <th>Số lượng</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e, i) => (
                    <tr key={entries.length - i}>
                      <td>
                        {new Date(e.time).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                      </td>
                      <td>{e.action}</td>
                      <td>
                        {tokens(e.amount)} {e.asset}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>Chưa có thao tác trong phiên demo này.</p>
            )}
          </>
        )}
      </section>
      <p role="status">{notice}</p>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="earn-action-title">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || busy) return;
            setBusy(true);
            setError('');
            const operation = (
              { 'Cung cấp': 'supply', Rút: 'withdraw', Vay: 'borrow', 'Trả nợ': 'repay' } as const
            )[action];
            const body = { action: operation, asset, amount };
            const fingerprint = JSON.stringify(body);
            if (pending.current?.fingerprint !== fingerprint)
              pending.current = { fingerprint, id: crypto.randomUUID() };
            try {
              await accountDemoRequest('earn/operations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...body, requestId: pending.current.id }),
              });
              const response = await accountDemoRequest('earn/positions');
              const data = await response.json();
              setPosition(data.position);
              setEntries(data.entries);
              pending.current = null;
              setNotice('Đã mô phỏng: ' + action + ' ' + tokens(amount) + ' ' + asset + '.');
              dialog.current?.close();
            } catch {
              setError('Chưa xác nhận được Earn demo. Thử lại cùng yêu cầu.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <header>
            <h2 id="earn-action-title">{action} · Demo</h2>
            <button type="button" aria-label="Đóng" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </header>
          <label>
            Tài sản
            <select
              value={asset}
              onChange={(e) => {
                setAsset(e.target.value as Asset);
                setQuantity('');
              }}
            >
              <option>DBUSDC</option>
              {(action === 'Rút' || action === 'Cung cấp') && <option>SUI</option>}
            </select>
          </label>
          <label>
            Số lượng
            <input
              autoComplete="off"
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <div className={styles.limit}>
            Khả dụng: {tokens(limit)} {asset}
            <button type="button" onClick={() => setQuantity(String(limit / 100))}>
              Tối đa
            </button>
          </div>
          {quantity && !valid && (
            <p role="alert">
              {amount > limit
                ? 'Vượt số dư hoặc hạn mức khả dụng.'
                : 'Nhập số dương với tối đa hai chữ số thập phân.'}
            </p>
          )}
          <p>
            Hệ số an toàn sau thao tác: <strong>{health(projected)}</strong>
          </p>
          <button className={styles.confirm} disabled={!valid || busy}>
            Xác nhận mô phỏng
          </button>
        </form>
      </dialog>
    </div>
  );
}
