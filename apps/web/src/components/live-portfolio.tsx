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
  showBalances = true,
  showValuation = showBalances,
  onWalletChange,
}: {
  owner?: string;
  historyEnabled?: boolean;
  showBalances?: boolean;
  showValuation?: boolean;
  onWalletChange?: (wallet: PortfolioWallet | undefined) => void;
}) {
  if (!showBalances && !historyEnabled && !showValuation) return null;
  return owner ? (
    <PortfolioForOwner
      key={owner}
      owner={owner}
      historyEnabled={historyEnabled}
      showBalances={showBalances}
      showValuation={showValuation}
      onWalletChange={onWalletChange}
    />
  ) : (
    <p>Kết nối ví để đọc danh mục Testnet.</p>
  );
}
function PortfolioForOwner({
  owner,
  historyEnabled,
  showBalances,
  showValuation,
  onWalletChange,
}: {
  owner: string;
  historyEnabled: boolean;
  showBalances: boolean;
  showValuation: boolean;
  onWalletChange?: (wallet: PortfolioWallet | undefined) => void;
}) {
  const [wallet, setWallet] = useState<PortfolioWallet>();
  const [history, setHistory] = useState<PortfolioHistory>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [days, setDays] = useState(30);
  useEffect(() => {
    const controller = new AbortController();
    onWalletChange?.(undefined);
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
          onWalletChange?.(next);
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
          if (!historical.ok) throw new Error('Không đọc được lịch sử định giá. Hãy thử lại.');
          const data = portfolioHistorySchema.parse(await historical.json());
          if (!controller.signal.aborted) setHistory(data);
        }
      } catch (error) {
        if (!controller.signal.aborted) setError((error as Error).message);
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [days, historyEnabled, onWalletChange, owner, revision]);
  const plotted =
    history?.snapshots.flatMap((point) => {
      const value = point.value ?? point.partialValue;
      return value === undefined || (point.value === null && point.valuedAssets === 0)
        ? []
        : [{ ...point, plottedValue: value }];
    }) ?? [];
  const max = Math.max(1, ...plotted.map((point) => point.plottedValue));
  const fullSegments: string[][] = [];
  let segment: string[] = [];
  for (const [index, point] of (history?.snapshots ?? []).entries()) {
    if (point.value === null) {
      if (segment.length) fullSegments.push(segment);
      segment = [];
      continue;
    }
    segment.push(
      `${10 + (index * 580) / Math.max(1, (history?.snapshots.length ?? 1) - 1)},${150 - (point.value * 140) / max}`,
    );
  }
  if (segment.length) fullSegments.push(segment);
  return (
    <section
      className={styles.positions}
      aria-label={
        showBalances
          ? 'Tổng quan danh mục Testnet'
          : historyEnabled
            ? 'Lịch sử định giá ví'
            : 'Định giá danh mục hiện tại'
      }
    >
      <div className={styles.panelTitle}>
        {showBalances ? (
          <h2>Số dư ví Testnet</h2>
        ) : historyEnabled ? (
          <h3>Giá trị lịch sử được ghi nhận</h3>
        ) : (
          <h3>Định giá danh mục hiện tại</h3>
        )}
        <button
          className="btn btn-secondary"
          disabled={pending}
          onClick={() => {
            setPending(true);
            setRevision((value) => value + 1);
          }}
        >
          {showBalances ? 'Đọc lại số dư' : historyEnabled ? 'Làm mới lịch sử' : 'Đọc lại giá trị'}
        </button>
      </div>
      {showBalances && <p>Chỉ đọc các token hỗ trợ trong ví Testnet.</p>}
      {pending && (
        <p role="status">
          {showBalances ? 'Đang đọc số dư Testnet…' : 'Đang đọc lịch sử định giá…'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {showBalances && wallet && !error && (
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
      {showValuation && wallet?.valuation && !error && (
        <div aria-label="Định giá danh mục hiện tại">
          <h3>Giá trị hiện tại · DBUSDC</h3>
          <p>
            {wallet.valuation.totalAssets > 0 && wallet.valuation.valuedAssets === 0
              ? 'Chưa định giá được'
              : `${wallet.valuation.partialValue.toLocaleString('vi-VN', { maximumFractionDigits: 8 })} DBUSDC`}
            {' · '}
            {wallet.valuation.valuedAssets}/{wallet.valuation.totalAssets} tài sản được định giá
          </p>
          {wallet.valuation.missingPrices.length > 0 && (
            <>
              <p role="status">Thiếu giá tham chiếu cho các tài sản sau:</p>
              <ul>
                {wallet.valuation.missingPrices.map((coin) => (
                  <li key={coin.symbol}>
                    {coin.symbol}: {formatRawAmount(coin.raw, coin.decimals)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <small>
            Giá tham chiếu lúc {new Date(wallet.valuation.asOf).toLocaleString('vi-VN')}
          </small>
        </div>
      )}
      {historyEnabled && showBalances && <h3>Giá trị lịch sử được ghi nhận</h3>}
      {historyEnabled && (
        <label>
          Khoảng thời gian{' '}
          <select
            aria-label="Khoảng thời gian lịch sử"
            value={days}
            onChange={(event) => {
              setHistory(undefined);
              setPending(true);
              setDays(Number(event.target.value));
            }}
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
          {plotted.length > 0 && (
            <svg
              viewBox="0 0 600 160"
              role="img"
              aria-label="Giá trị DBUSDC đã quan sát; điểm một phần được đánh dấu riêng và không nối với đường định giá đầy đủ"
            >
              {fullSegments
                .filter((points) => points.length > 1)
                .map((points, index) => (
                  <polyline
                    key={`complete-${index}`}
                    fill="none"
                    stroke="currentColor"
                    points={points.join(' ')}
                  />
                ))}
              {(history?.snapshots ?? []).map((point, index) =>
                point.value === null &&
                point.partialValue !== undefined &&
                (point.valuedAssets === undefined || point.valuedAssets > 0) ? (
                  <circle
                    key={point.time}
                    cx={10 + (index * 580) / Math.max(1, (history?.snapshots.length ?? 1) - 1)}
                    cy={150 - (point.partialValue * 140) / max}
                    r="4"
                    fill="var(--color-warning)"
                  >
                    <title>
                      Định giá một phần: {point.partialValue.toLocaleString('vi-VN')} DBUSDC; độ phủ{' '}
                      {point.valuedAssets ?? 0}/{point.totalAssets ?? '?'} tài sản
                    </title>
                  </circle>
                ) : null,
              )}
            </svg>
          )}
          {plotted.some(
            (point) =>
              point.value === null &&
              point.partialValue !== undefined &&
              (point.valuedAssets === undefined || point.valuedAssets > 0),
          ) && <p>Điểm màu vàng là giá trị một phần, không thể so sánh như lãi/lỗ.</p>}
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
                        : `${point.value.toLocaleString('vi-VN')} DBUSDC`}
                      {point.value === null &&
                        point.partialValue !== undefined &&
                        (point.valuedAssets ?? 0) > 0 && (
                          <small>
                            {' '}
                            (một phần: {point.partialValue.toLocaleString('vi-VN')} DBUSDC,{' '}
                            {point.valuedAssets ?? 0}/{point.totalAssets ?? '?'} tài sản)
                          </small>
                        )}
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
      ) : null}
    </section>
  );
}
