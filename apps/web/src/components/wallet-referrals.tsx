'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { walletReferralsSchema } from '@whaledex/shared';
import { useSandbox } from '../lib/use-sandbox';
import styles from './wallet-referrals.module.css';

const VerifiedWallet = dynamic(
  () => import('./verified-wallet').then((module) => module.VerifiedWallet),
  { ssr: false, loading: () => <p role="status">Đang tải ví…</p> },
);
const SpotReferral = dynamic(
  () => import('./spot-referral').then((module) => module.SpotReferral),
  {
    ssr: false,
    loading: () => <p role="status">Đang tải dữ liệu giới thiệu DeepBook…</p>,
  },
);

export function WalletReferrals() {
  return (
    <>
      <VerifiedWallet>{(address) => <ReferralAccount address={address} />}</VerifiedWallet>
      <SpotReferral />
    </>
  );
}

function ReferralAccount({ address }: { address: string }) {
  const { data, pending, error, request } = useSandbox(
    'wallet/referrals',
    walletReferralsSchema,
    address,
  );
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.disclosure}>
          Mã mời ghi nhận lượt giới thiệu trong WhaleDEX. Mục phí DeepBook bên dưới dùng referral
          riêng trên Sui Testnet.
        </p>
      </header>

      {pending && <p role="status">Đang tải dữ liệu giới thiệu…</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" onClick={() => void request()}>
            Tải lại
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}

      {data && (
        <section className={styles.panel} aria-label="Thông tin giới thiệu của ví">
          <dl className={styles.metrics}>
            <div>
              <dt>Người tham gia qua mã của bạn</dt>
              <dd>{data.referralCount}</dd>
            </div>
            <div>
              <dt>Mã bạn đã dùng</dt>
              <dd>{data.referredBy ?? 'Chưa dùng mã'}</dd>
            </div>
          </dl>

          {data.inviteCode ? (
            <div className={styles.codeRow}>
              <label htmlFor="invite-code">Mã giới thiệu của bạn</label>
              <input id="invite-code" readOnly value={data.inviteCode} />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(data.inviteCode!)
                    .then(() => setNotice('Đã sao chép mã giới thiệu.'))
                    .catch(() => setNotice('Không thể sao chép tự động. Hãy chọn và sao chép mã.'));
                }}
              >
                Sao chép mã
              </button>
            </div>
          ) : (
            <button type="button" disabled={pending} onClick={() => void request('/create', {})}>
              Tạo mã giới thiệu
            </button>
          )}

          {data.canRedeem ? (
            <form
              className={styles.redeem}
              onSubmit={(event) => {
                event.preventDefault();
                void request('/redeem', { code: code.trim().toUpperCase() }).then((result) => {
                  if (result) {
                    setCode('');
                    setNotice('Đã ghi nhận mã giới thiệu cho ví này.');
                  }
                });
              }}
            >
              <label htmlFor="redeem-code">Mã từ người đã mời bạn</label>
              <input
                id="redeem-code"
                autoComplete="off"
                required
                minLength={10}
                maxLength={10}
                pattern="[A-Za-z0-9]{10}"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
              <button type="submit" disabled={pending || code.length !== 10}>
                Ghi nhận mã
              </button>
            </form>
          ) : (
            <p className={styles.note}>
              Ví này đã ghi nhận một mã giới thiệu. Mỗi ví chỉ dùng được một mã.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
