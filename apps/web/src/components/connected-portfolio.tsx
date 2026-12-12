'use client';

import { useCurrentAccount, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { accountManagersSchema, portfolioPnlSchema, type PortfolioWallet } from '@whaledex/shared';
import { applicationRequest } from '../lib/application-client';
import { LivePortfolio, formatRawAmount } from './live-portfolio';
import styles from './portfolio-analytics.module.css';
import { RealizedPnlHistory } from './realized-pnl-history';
import { localizeCoverageReason } from './portfolio-analytics-copy';

const sessionSchema = z.object({ address: z.string(), expiresAt: z.number().int().positive() });
const challengeSchema = z.object({
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  message: z.string().min(1),
});

export function ConnectedPortfolio({
  onValuation,
}: {
  onValuation?: (wallet: PortfolioWallet | undefined) => void;
}) {
  const account = useCurrentAccount();
  return account ? (
    <PortfolioSession key={account.address} account={account} onValuation={onValuation} />
  ) : (
    <section className={styles.walletOverview} aria-labelledby="wallet-portfolio-title">
      <h2 id="wallet-portfolio-title">Lịch sử và PnL</h2>
      <LivePortfolio />
    </section>
  );
}

function PortfolioSession({
  account,
  onValuation,
}: {
  account: NonNullable<ReturnType<typeof useCurrentAccount>>;
  onValuation?: (wallet: PortfolioWallet | undefined) => void;
}) {
  const kit = useDAppKit();
  const active = useRef<AbortController | null>(null);
  const [expiresAt, setExpiresAt] = useState<number>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    async function restore() {
      const response = await fetch('/api/application/auth/session', {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) return;
      const session = sessionSchema.parse(await response.json());
      if (!controller.signal.aborted && session.address === account.address) {
        setExpiresAt(session.expiresAt);
      }
    }
    void restore().catch(() => {});
    return () => controller.abort();
  }, [account.address]);

  useEffect(() => {
    if (expiresAt === undefined) return;
    const timer = window.setTimeout(
      () => setExpiresAt(undefined),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  async function changeConsent() {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || working) return;
    setWorking(true);
    setError('');
    try {
      if (expiresAt !== undefined) {
        const response = await applicationRequest('auth/logout', { method: 'POST', signal });
        if (!response.ok) throw new Error('Logout failed');
        if (!signal.aborted) setExpiresAt(undefined);
        return;
      }
      const post = (path: string, body: unknown) =>
        applicationRequest(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });
      const issued = await post('auth/challenge', { address: account.address });
      if (!issued.ok) throw new Error('Challenge failed');
      const challenge = challengeSchema.parse(await issued.json());
      if (signal.aborted) return;
      const { signature } = await kit.signPersonalMessage({
        account,
        message: new TextEncoder().encode(challenge.message),
      });
      if (signal.aborted) return;
      const verified = await post('auth/verify', { nonce: challenge.nonce, signature });
      if (!verified.ok) throw new Error('Verification failed');
      const session = sessionSchema.parse(await verified.json());
      if (session.address !== account.address) throw new Error('Wallet mismatch');
      if (!signal.aborted) setExpiresAt(session.expiresAt);
    } catch {
      if (!signal.aborted) {
        setError(
          expiresAt === undefined
            ? 'Không xác minh được ví. Hãy thử lại.'
            : 'Không tắt được lịch sử. Hãy thử lại.',
        );
      }
    } finally {
      if (!signal.aborted) setWorking(false);
    }
  }

  return (
    <section className={styles.connectedPortfolio} aria-labelledby="wallet-portfolio-title">
      <header className={styles.heading}>
        <div>
          <h2 id="wallet-portfolio-title">Lịch sử &amp; định giá</h2>
          <span className={styles.environmentTag}>Sui Testnet</span>
        </div>
        <button
          type="button"
          className={styles.historyToggle}
          aria-pressed={expiresAt !== undefined}
          disabled={working}
          onClick={() => void changeConsent()}
        >
          {working
            ? 'Đang cập nhật…'
            : expiresAt === undefined
              ? 'Bật lịch sử ví'
              : 'Tắt lịch sử ví'}
        </button>
      </header>
      {expiresAt === undefined ? (
        <p className={styles.intro}>
          Xác minh chữ ký để đọc lịch sử ví và tính PnL Spot. Quyền này không thể ký giao dịch.
        </p>
      ) : (
        <PortfolioPnlPanel owner={account.address} />
      )}
      <LivePortfolio
        owner={account.address}
        historyEnabled={expiresAt !== undefined}
        showBalances={false}
        showValuation
        onWalletChange={onValuation}
      />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function PortfolioPnlPanel({ owner }: { owner: string }) {
  const [managers, setManagers] = useState<string[]>([]);
  const [manager, setManager] = useState('');
  const [pnl, setPnl] = useState<ReturnType<typeof portfolioPnlSchema.parse>>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function loadManagers() {
      try {
        const response = await fetch(`/api/account-data/${owner}/managers`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Không đọc được tài khoản DeepBook.');
        const data = accountManagersSchema.parse(await response.json());
        if (controller.signal.aborted) return;
        const ids = data.managers.map(({ id }) => id);
        setManagers(ids);
        setManager((current) => (ids.includes(current) ? current : (ids[0] ?? '')));
        if (!ids.length) {
          setPending(false);
          setPnl(undefined);
        }
        setError('');
      } catch {
        if (!controller.signal.aborted) setError('Không đọc được danh sách tài khoản DeepBook.');
      }
    }
    void loadManagers();
    return () => controller.abort();
  }, [owner]);

  useEffect(() => {
    const controller = new AbortController();
    if (!manager) {
      return () => controller.abort();
    }
    let loading = false;
    async function loadPnl() {
      if (loading || document.visibilityState === 'hidden') return;
      loading = true;
      try {
        const response = await applicationRequest(
          `portfolio/pnl?address=${encodeURIComponent(owner)}&manager=${encodeURIComponent(manager)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('Không tải được PnL Spot.');
        const data = portfolioPnlSchema.parse(await response.json());
        if (!controller.signal.aborted) {
          setPnl(data);
          setError('');
        }
      } catch {
        if (!controller.signal.aborted)
          setError('Chưa làm mới được PnL Spot. Trang sẽ tự thử lại.');
      } finally {
        loading = false;
        if (!controller.signal.aborted) setPending(false);
      }
    }
    void loadPnl();
    const timer = window.setInterval(loadPnl, 30_000);
    document.addEventListener('visibilitychange', loadPnl);
    window.addEventListener('focus', loadPnl);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', loadPnl);
      window.removeEventListener('focus', loadPnl);
    };
  }, [manager, owner]);

  const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });
  const estimate = pnl?.estimate;
  function amount(value: number | null, indicative: number | null | undefined, empty: string) {
    if (value !== null) return `${number.format(value)} DBUSDC`;
    return indicative == null ? empty : `≈ ${number.format(indicative)} DBUSDC (ước tính)`;
  }
  return (
    <section className={styles.pnlSection} aria-labelledby="portfolio-pnl-title">
      <div className={styles.panelHeading}>
        <h2 id="portfolio-pnl-title">PnL Spot đã quan sát</h2>
        <label className={styles.managerControl}>
          <span>Tài khoản DeepBook</span>
          <select
            aria-label="Tài khoản DeepBook để tính PnL"
            disabled={!managers.length}
            value={manager}
            onChange={(event) => {
              setPnl(undefined);
              setPending(true);
              setError('');
              setManager(event.target.value);
            }}
          >
            {!managers.length && <option value="">Chưa có tài khoản</option>}
            {managers.map((id, index) => (
              <option key={id} value={id}>
                Tài khoản {index + 1} · {id.slice(0, 8)}…{id.slice(-6)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {pending && (
        <p className={styles.pendingState} role="status">
          Đang đọc dữ liệu giao dịch đã xác minh…
        </p>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {!pending && !error && managers.length === 0 && (
        <p className={styles.emptyState}>Ví chưa có tài khoản DeepBook đã xác minh.</p>
      )}
      {pnl && (
        <>
          <dl className={styles.managerMeta}>
            <div>
              <dt>Phạm vi</dt>
              <dd>
                {pnl.scope === 'balance-manager:spot' ? 'Spot · tài khoản đã chọn' : 'SUI/DBUSDC'}
              </dd>
            </div>
            <div>
              <dt>Lệnh khớp đã xác minh</dt>
              <dd>{pnl.coverage.observedFills}</dd>
            </div>
            <div>
              <dt>Cập nhật</dt>
              <dd>
                <time dateTime={new Date(pnl.updatedAt).toISOString()}>
                  {new Date(pnl.updatedAt).toLocaleTimeString('vi-VN')}
                </time>
              </dd>
            </div>
          </dl>
          <dl className={styles.pnlMetrics}>
            <div>
              <dt>Đã thực hiện</dt>
              <dd
                data-tone={
                  pnl.realized === null || pnl.realized === 0
                    ? 'muted'
                    : pnl.realized > 0
                      ? 'positive'
                      : 'negative'
                }
              >
                {amount(pnl.realized, estimate?.realized, 'Chưa đủ dữ liệu')}
              </dd>
            </div>
            <div>
              <dt>Chưa thực hiện</dt>
              <dd
                data-tone={
                  pnl.unrealized === null || pnl.unrealized === 0
                    ? 'muted'
                    : pnl.unrealized > 0
                      ? 'positive'
                      : 'negative'
                }
              >
                {amount(pnl.unrealized, estimate?.unrealized, 'Chưa đủ dữ liệu')}
              </dd>
            </div>
            <div>
              <dt>Giá trị hiện tại</dt>
              <dd data-tone={pnl.currentValue === null ? 'muted' : undefined}>
                {amount(pnl.currentValue, estimate?.currentValue, 'Chưa đủ giá')}
              </dd>
            </div>
          </dl>
          <div className={styles.coverageLine}>
            <span className={styles.coverageBadge} data-complete={pnl.coverage.complete}>
              {pnl.coverage.complete ? 'Đủ dữ liệu' : 'Độ phủ chưa đầy đủ'}
            </span>
            {pnl.coverage.mayBeTruncated && <span>Lịch sử lệnh khớp có thể bị giới hạn</span>}
          </div>
          <details className={styles.coverageDetails}>
            <summary>Độ phủ và giả định tính PnL</summary>
            <ul>
              {pnl.coverage.reasons.map((reason) => (
                <li key={reason}>{localizeCoverageReason(reason)}</li>
              ))}
              {!pnl.coverage.reasons.length && <li>Không có cảnh báo độ phủ.</li>}
              {pnl.coverage.unsupportedMarkets.length > 0 && (
                <li>
                  Cặp chưa đủ dữ liệu để quy đổi PnL:{' '}
                  {pnl.coverage.unsupportedMarkets
                    .map((market) => market.replace('_', '/'))
                    .join(', ')}
                  .
                </li>
              )}
              {pnl.coverage.unknownBasisAssets.length > 0 && (
                <li>
                  Token chưa xác minh đủ giá vốn: {pnl.coverage.unknownBasisAssets.join(', ')}.
                </li>
              )}
            </ul>
            {estimate && (
              <div className={styles.secondaryDetails}>
                <strong>Chi tiết ước tính</strong>
                <p className={styles.estimateNote}>
                  Dùng giá khớp DeepBook Testnet gần nhất, tối đa 7 ngày.
                </p>
                <dl className={styles.estimateFacts}>
                  {estimate.usesTransferBasis && (
                    <div>
                      <dt>Giá vốn token nạp</dt>
                      <dd>Ước tính tại thời điểm nạp</dd>
                    </div>
                  )}
                  {estimate.suiAsOf && (
                    <div>
                      <dt>Giá SUI</dt>
                      <dd>{new Date(estimate.suiAsOf).toLocaleString('vi-VN')}</dd>
                    </div>
                  )}
                  {estimate.deepAsOf && (
                    <div>
                      <dt>Giá DEEP</dt>
                      <dd>{new Date(estimate.deepAsOf).toLocaleString('vi-VN')}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
            <div className={styles.secondaryDetails}>
              <strong>Hoạt động ví đã quan sát</strong>
              <dl className={styles.coverageFacts}>
                <div>
                  <dt>Giao dịch đã đọc</dt>
                  <dd>{pnl.coverage.observedActivity}</dd>
                </div>
                <div>
                  <dt>Swap</dt>
                  <dd>{pnl.coverage.walletSwaps}</dd>
                </div>
                <div>
                  <dt>Chuyển ngoài</dt>
                  <dd>{pnl.coverage.externalTransfers}</dd>
                </div>
                <div>
                  <dt>Chuyển tài khoản</dt>
                  <dd>{pnl.coverage.managerTransfers}</dd>
                </div>
                <div>
                  <dt>Chưa phân loại</dt>
                  <dd>{pnl.coverage.unclassifiedActivity}</dd>
                </div>
                <div>
                  <dt>Gas đã quan sát</dt>
                  <dd>{formatRawAmount(pnl.coverage.walletGasSuiRaw, 9)} SUI</dd>
                </div>
              </dl>
            </div>
          </details>
          <details className={styles.historyDetails}>
            <summary>Mốc PnL · {pnl.realizedSeries.length}</summary>
            <RealizedPnlHistory series={pnl.realizedSeries} reasons={[]} now={pnl.updatedAt} />
          </details>
        </>
      )}
    </section>
  );
}
