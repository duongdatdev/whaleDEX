'use client';
import { useEffect, useState } from 'react';
import {
  portfolioWalletSchema,
  portfolioHistorySchema,
  type PortfolioWallet,
  type PortfolioHistory,
} from '@whaledex/shared';
import styles from '../app/assets/portfolio.module.css';

export function formatRawAmount(raw: string, decimals: number): string {
  if (raw.startsWith('-')) return '-' + formatRawAmount(raw.slice(1), decimals);
  const padded = raw.padStart(decimals + 1, '0');
  if (!decimals) return padded;
  const fraction = padded.slice(-decimals).replace(/0+$/, '');
  return padded.slice(0, -decimals) + (fraction ? '.' + fraction : '');
}
export function LivePortfolio({
  owner,
  historyEnabled = false,
}: {
  owner?: string;
  historyEnabled?: boolean;
}) {
  return owner ? (
    <PortfolioForOwner key={owner} owner={owner} historyEnabled={historyEnabled} />
  ) : (
    <p>Kết nối ví để đọc danh mục Testnet.</p>
  );
}
function PortfolioForOwner({ owner, historyEnabled }: { owner: string; historyEnabled: boolean }) {
  const [wallet, setWallet] = useState<PortfolioWallet>();
  const [history, setHistory] = useState<PortfolioHistory>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [days, setDays] = useState(30);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          '/api/application/portfolio?address=' + encodeURIComponent(owner),
          { cache: 'no-store', signal: controller.signal },
        );
        if (!response.ok) throw new Error('Không đọc được danh mục Testnet. Hãy thử lại.');
        const next = portfolioWalletSchema.parse(await response.json());
        if (!controller.signal.aborted) {
          setWallet(next);
          setError('');
        }
        if (historyEnabled) {
          const historical = await fetch(
            '/api/application/portfolio/history?address=' +
              encodeURIComponent(owner) +
              '&days=' +
              days,
            { cache: 'no-store', signal: controller.signal },
          );
          if (historical.ok) {
            const data = portfolioHistorySchema.parse(await historical.json());
            if (!controller.signal.aborted) setHistory(data);
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) setError((error as Error).message);
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [days, historyEnabled, owner, revision]);
  const valued = history?.snapshots.filter((point) => point.value !== null) ?? [];
  const max = Math.max(1, ...valued.map((point) => point.value!));
  return (
    <section className={styles.positions} aria-label="Tổng quan danh mục Testnet">
      <h2>Số dư ví Testnet</h2>
      <p>Chỉ đọc các token hỗ trợ trong ví. Số dư BalanceManager và token khác nằm bên dưới.</p>
      <button
        className="btn btn-secondary"
        disabled={pending}
        onClick={() => {
          setPending(true);
          setRevision((value) => value + 1);
        }}
      >
        Đọc lại số dư
      </button>
      {pending && <p role="status">Đang đọc số dư Testnet…</p>}
      {error && <p role="alert">{error}</p>}
      {wallet && (
        <>
          <p>Cập nhật: {new Date(wallet.updatedAt).toLocaleString('vi-VN')}</p>
          <table>
            <caption>Số dư token do nhà cung cấp Testnet trả về</caption>
            <thead>
              <tr>
                <th>Token</th>
                <th>Số lượng</th>
              </tr>
            </thead>
            <tbody>
              {wallet.balances.map((coin) => (
                <tr key={coin.coinType}>
                  <th>{coin.symbol}</th>
                  <td>{formatRawAmount(coin.raw, coin.decimals)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!wallet.balances.length && <p>Ví chưa có token được hỗ trợ.</p>}
        </>
      )}
      {historyEnabled && <h3>Giá trị lịch sử được ghi nhận</h3>}
      {historyEnabled && (
        <label>
          Khoảng thời gian{' '}
          <select
            aria-label="Khoảng thời gian lịch sử"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={7}>7 ngày</option>
            <option value={30}>30 ngày</option>
          </select>
        </label>
      )}
      {historyEnabled && history ? (
        <>
          <p>
            Độ phủ: {history.recordedDays}/{history.requestedDays} ngày.{' '}
            {history.complete
              ? 'Đủ định giá trong kỳ được ghi.'
              : 'Chưa đủ lịch sử hoặc giá quy đổi.'}{' '}
            Không tính lãi/lỗ khi chưa có đầy đủ dòng tiền.
          </p>
          {valued.length > 1 && (
            <svg
              viewBox="0 0 600 160"
              role="img"
              aria-label="Các giá trị ví đã quan sát, quy đổi DBUSDC"
            >
              <polyline
                fill="none"
                stroke="currentColor"
                points={valued
                  .map(
                    (point, index) =>
                      `${10 + (index * 580) / (valued.length - 1)},${150 - (point.value! * 140) / max}`,
                  )
                  .join(' ')}
              />
            </svg>
          )}
          {history.snapshots.length ? (
            <table>
              <caption>Giá trị quan sát, không nội suy ngày thiếu</caption>
              <thead>
                <tr>
                  <th>Thời điểm</th>
                  <th>Giá trị DBUSDC</th>
                  <th>Thiếu giá</th>
                </tr>
              </thead>
              <tbody>
                {history.snapshots.map((point) => (
                  <tr key={point.time}>
                    <td>{new Date(point.time).toLocaleDateString('vi-VN')}</td>
                    <td>
                      {point.value === null
                        ? 'Chưa đủ dữ liệu'
                        : point.value.toLocaleString('vi-VN')}
                    </td>
                    <td>{point.missingPrices.join(', ') || 'Không'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Chưa ghi nhận lịch sử. Lịch sử bắt đầu từ lần đọc số dư đầu tiên.</p>
          )}
        </>
      ) : historyEnabled ? (
        <p>Chưa tải được lịch sử định giá. Không có số liệu lãi/lỗ.</p>
      ) : null}
    </section>
  );
}
