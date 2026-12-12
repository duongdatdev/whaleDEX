'use client';

import { useCurrentAccount, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { accountManagersSchema, portfolioPnlSchema, type PortfolioWallet } from '@whaledex/shared';
import { applicationRequest } from '../lib/application-client';
import { LivePortfolio, formatRawAmount } from './live-portfolio';
import styles from '../app/assets/portfolio.module.css';
import { RealizedPnlHistory } from './realized-pnl-history';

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
    <section className={`panel ${styles.walletOverview}`} aria-labelledby="wallet-portfolio-title">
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
    <section className={`panel ${styles.walletOverview}`} aria-labelledby="wallet-portfolio-title">
      <h2 id="wallet-portfolio-title">Lịch sử và PnL</h2>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={working}
        onClick={() => void changeConsent()}
      >
        {expiresAt === undefined ? 'Xác minh ví để xem lịch sử' : 'Tắt lịch sử ví'}
      </button>
      {expiresAt === undefined ? (
        <p>Cho phép đọc lịch sử ví để xem PnL Spot của tài khoản DeepBook.</p>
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
      {error && <p role="alert">{error}</p>}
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
    <section className={styles.positions} aria-labelledby="portfolio-pnl-title">
      <div className={styles.sectionTitle}>
        <h2 id="portfolio-pnl-title">PnL Spot đã quan sát</h2>
        <label>
          Tài khoản DeepBook{' '}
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
      {pending && <p role="status">Đang tính PnL từ fills đã xác minh…</p>}
      {error && <p role="alert">{error}</p>}
      {!pending && !error && managers.length === 0 && (
        <p>Ví chưa có tài khoản DeepBook đã xác minh.</p>
      )}
      {pnl && (
        <>
          <p>
            {pnl.scope === 'balance-manager:spot'
              ? 'Thị trường Spot của tài khoản đã chọn'
              : 'SUI/DBUSDC của tài khoản đã chọn'}{' '}
            · Testnet · {pnl.coverage.observedFills} lượt khớp đã xác minh · Cập nhật{' '}
            <time dateTime={new Date(pnl.updatedAt).toISOString()}>
              {new Date(pnl.updatedAt).toLocaleTimeString('vi-VN')}
            </time>
          </p>
          <dl>
            <div>
              <dt>Đã thực hiện · FIFO</dt>
              <dd>{amount(pnl.realized, estimate?.realized, 'Chưa đủ dữ liệu')}</dd>
            </div>
            <div>
              <dt>Chưa thực hiện</dt>
              <dd>{amount(pnl.unrealized, estimate?.unrealized, 'Chưa đủ dữ liệu')}</dd>
            </div>
            <div>
              <dt>Giá trị hiện tại</dt>
              <dd>{amount(pnl.currentValue, estimate?.currentValue, 'Chưa đủ giá')}</dd>
            </div>
          </dl>
          {estimate && (
            <p>
              Ước tính dùng giá khớp DeepBook Testnet gần nhất trước mỗi thời điểm, tối đa 7 ngày.
              {estimate.usesTransferBasis &&
                ' Giá vốn token nạp được ước tính theo giá tại thời điểm nạp.'}
              {estimate.suiAsOf &&
                ` Giá quy đổi SUI theo lượt khớp lúc ${new Date(estimate.suiAsOf).toLocaleString('vi-VN')}.`}
              {estimate.deepAsOf &&
                ` Mốc quy đổi DEEP/DBUSDC lúc ${new Date(estimate.deepAsOf).toLocaleString('vi-VN')}.`}
            </p>
          )}
          <p>
            Độ phủ: {pnl.coverage.complete ? 'đầy đủ' : 'chưa đầy đủ'}. Dữ liệu fills có thể bị giới
            hạn. Giá vốn chưa xác minh chỉ xuất hiện trong phần ước tính khi có dữ liệu Testnet.
          </p>
          {pnl.coverage.unsupportedMarkets.length > 0 && (
            <p>
              Cặp chưa đủ dữ liệu để quy đổi PnL:{' '}
              {pnl.coverage.unsupportedMarkets.map((market) => market.replace('_', '/')).join(', ')}
              .
            </p>
          )}
          {pnl.coverage.unknownBasisAssets.length > 0 && (
            <p>Token chưa xác minh đủ giá vốn: {pnl.coverage.unknownBasisAssets.join(', ')}.</p>
          )}
          <p>
            Hoạt động ví gần đây (ngoài PnL tài khoản): {pnl.coverage.observedActivity} giao dịch đã
            đọc, {pnl.coverage.walletSwaps} swap, {pnl.coverage.externalTransfers} chuyển ngoài,{' '}
            {pnl.coverage.managerTransfers} chuyển tài khoản, {pnl.coverage.unclassifiedActivity}{' '}
            chưa phân loại. Gas ví đã quan sát: {formatRawAmount(pnl.coverage.walletGasSuiRaw, 9)}{' '}
            SUI.
          </p>
          <RealizedPnlHistory
            series={pnl.realizedSeries}
            reasons={pnl.coverage.reasons}
            now={pnl.updatedAt}
          />
        </>
      )}
    </section>
  );
}
