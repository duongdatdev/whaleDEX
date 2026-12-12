'use client';
import { useEffect, useState } from 'react';
import {
  portfolioWalletSchema,
  portfolioHistorySchema,
  type PortfolioWallet,
  type PortfolioHistory,
} from '@whaledex/shared';
import styles from './portfolio-analytics.module.css';

export function formatRawAmount(raw: string, decimals: number): string {
  if (raw.startsWith('-')) return '-' + formatRawAmount(raw.slice(1), decimals);
  const padded = raw.padStart(decimals + 1, '0');
  if (!decimals) return padded;
  const fraction = padded.slice(-decimals).replace(/0+$/, '');
  return padded.slice(0, -decimals) + (fraction ? '.' + fraction : '');
}

function formatSnapshotTime(time: number): string {
  const date = new Date(time);
  const dateKey = new Intl.DateTimeFormat('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return `${dateKey} · ${new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(date)}`;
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
      className={styles.valuationSection}
      aria-label={
        showBalances
          ? 'Tổng quan danh mục Testnet'
          : historyEnabled
            ? 'Lịch sử định giá ví'
            : 'Định giá danh mục hiện tại'
      }
    >
      <div className={styles.panelHeading}>
        {showBalances ? (
          <h2>Số dư ví Testnet</h2>
        ) : historyEnabled ? (
          <h3>Giá trị lịch sử được ghi nhận</h3>
        ) : (
          <h3>Định giá danh mục hiện tại</h3>
        )}
        <button
          className={styles.refreshButton}
          disabled={pending}
          onClick={() => {
            setPending(true);
            setRevision((value) => value + 1);
          }}
        >
          {showBalances ? 'Đọc lại số dư' : historyEnabled ? 'Làm mới lịch sử' : 'Đọc lại giá trị'}
        </button>
      </div>
      {showBalances && (
        <p className={styles.subtle}>Chỉ đọc các token được hỗ trợ trong ví Testnet.</p>
      )}
      {pending && (
        <p className={styles.pendingState} role="status">
          {showBalances ? 'Đang đọc số dư Testnet…' : 'Đang đọc lịch sử định giá…'}
        </p>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {showBalances && wallet && !error && (
        <div className={styles.plainSection}>
          <p>Cập nhật: {new Date(wallet.updatedAt).toLocaleString('vi-VN')}</p>
          <table className={styles.balanceTable}>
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
          {!wallet.balances.length && (
            <p className={styles.emptyState}>Ví chưa có token được hỗ trợ.</p>
          )}
        </div>
      )}
      {showValuation && wallet?.valuation && !error && (
        <div className={styles.plainSection} aria-label="Định giá danh mục hiện tại">
          <div className={styles.valuationTitle}>
            <h3>Giá trị hiện tại</h3>
            <small>DBUSDC</small>
          </div>
          <dl className={styles.valuationMetrics}>
            <div>
              <dt>
                {wallet.valuation.valuedAssets < wallet.valuation.totalAssets
                  ? 'Giá trị đã định giá'
                  : 'Tổng giá trị'}
              </dt>
              <dd>
                {wallet.valuation.totalAssets > 0 && wallet.valuation.valuedAssets === 0
                  ? 'Chưa định giá được'
                  : `${wallet.valuation.valuedAssets < wallet.valuation.totalAssets ? '≈ ' : ''}${wallet.valuation.partialValue.toLocaleString('vi-VN', { maximumFractionDigits: 8 })} DBUSDC`}
              </dd>
            </div>
            <div>
              <dt>Có giá tham chiếu</dt>
              <dd>
                {wallet.valuation.valuedAssets}/{wallet.valuation.totalAssets}
              </dd>
            </div>
            <div>
              <dt>Cập nhật</dt>
              <dd>{new Date(wallet.valuation.asOf).toLocaleTimeString('vi-VN')}</dd>
            </div>
          </dl>
          {wallet.valuation.missingPrices.length > 0 && (
            <details className={styles.missingPrices}>
              <summary>
                Thiếu giá · {wallet.valuation.missingPrices.map((coin) => coin.symbol).join(', ')}
              </summary>
              <div className={styles.balanceTableWrap}>
                <table className={styles.missingTable}>
                  <thead>
                    <tr>
                      <th scope="col">Tài sản</th>
                      <th scope="col">Số dư ví</th>
                      <th scope="col">Giá</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wallet.valuation.missingPrices.map((coin) => (
                      <tr key={coin.symbol}>
                        <th scope="row">{coin.symbol}</th>
                        <td>{formatRawAmount(coin.raw, coin.decimals)}</td>
                        <td>Chưa có</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          <p className={styles.subtle}>Giá tham chiếu đã quan sát trên Testnet.</p>
        </div>
      )}
      {historyEnabled && showBalances && <h3>Giá trị lịch sử được ghi nhận</h3>}
      {historyEnabled && (
        <label className={styles.periodControl}>
          <span>Khoảng thời gian</span>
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
          <div className={styles.coverageLine}>
            <span className={styles.coverageBadge} data-complete={history.complete}>
              {history.complete ? 'Đủ dữ liệu' : 'Chưa đủ dữ liệu'}
            </span>
            <span>
              {history.recordedDays}/{history.requestedDays} ngày
            </span>
          </div>
          {!history.complete && (
            <p className={styles.chartNote}>Chưa tính PnL khi thiếu dòng tiền đầy đủ.</p>
          )}
          {plotted.length > 0 && (
            <svg
              className={styles.chart}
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
          ) && (
            <p className={styles.chartNote}>
              Điểm màu vàng là giá trị một phần, không dùng để so sánh lãi/lỗ.
            </p>
          )}
          {history.snapshots.length ? (
            <table className={styles.historyTable}>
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
                    <td>
                      <time dateTime={new Date(point.time).toISOString()}>
                        {formatSnapshotTime(point.time)}
                      </time>
                    </td>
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
            <p className={styles.emptyState}>
              Chưa ghi nhận lịch sử. Lịch sử bắt đầu từ lần đọc số dư đầu tiên.
            </p>
          )}
        </>
      ) : null}
    </section>
  );
}
