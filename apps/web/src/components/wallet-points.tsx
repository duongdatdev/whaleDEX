'use client';

import dynamic from 'next/dynamic';
import { walletPointsSchema } from '@whaledex/shared';
import { useSandbox } from '../lib/use-sandbox';
import styles from './more-demo.module.css';

const VerifiedWallet = dynamic(
  () => import('./verified-wallet').then((module) => module.VerifiedWallet),
  {
    ssr: false,
    loading: () => <p role="status">Đang tải ví…</p>,
  },
);

export function WalletPoints() {
  return <VerifiedWallet>{(address) => <PointsLedger address={address} />}</VerifiedWallet>;
}

function PointsLedger({ address }: { address: string }) {
  const { data, pending, error, request } = useSandbox('points', walletPointsSchema, address);
  return (
    <section className={styles.panel}>
      <h2>Điểm WhaleDEX</h2>
      <p>Mỗi lần điểm danh hợp lệ cộng 10 điểm, tối đa một lần mỗi ngày UTC.</p>
      {pending && <p role="status">Đang tải sổ điểm…</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" onClick={() => void request()}>
            Tải lại
          </button>
        </p>
      )}
      {data && (
        <>
          <p>
            Tổng điểm <strong>{data.total}</strong>
          </p>
          <button
            type="button"
            disabled={pending || !data.canCheckIn}
            onClick={() => void request('/checkin')}
          >
            {data.canCheckIn ? 'Điểm danh hôm nay' : 'Đã điểm danh hôm nay'}
          </button>
          <h3>Lịch sử điểm danh</h3>
          {data.entries.length ? (
            <div className={styles.table}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Ngày</th>
                    <th scope="col">Điểm</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.entries].reverse().map((entry) => (
                    <tr key={entry.id}>
                      <th scope="row">{entry.period}</th>
                      <td>+{entry.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Ví này chưa có lượt điểm danh.</p>
          )}
        </>
      )}
    </section>
  );
}
