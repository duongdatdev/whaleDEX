import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export default function AssetsPage() {
  return (
    <SiteLayout active="assets">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Tài sản"
          description="Số dư ví, tài khoản giao dịch và hoạt động on-chain được giữ riêng rõ ràng."
        />
        <nav className="section-nav" aria-label="Khu vực tài sản">
          <a href="#balances" aria-current="page">
            Số dư
          </a>
          <Link href="/orders#account-heading">Tài khoản &amp; lệnh</Link>
          <a href="#activity">Hoạt động</a>
        </nav>
        <section id="balances" className="asset-section" aria-labelledby="balances-title">
          <h2 id="balances-title">Số dư</h2>
          <div className="trading-workspace">
            <WalletLoader view="assets" />
          </div>
        </section>
        <section id="activity" className="asset-section" aria-labelledby="activity-title">
          <div className="asset-section-heading">
            <div>
              <h2 id="activity-title">Hoạt động</h2>
              <p>Giao dịch, lệnh, khởi tạo tài khoản, nạp và rút được xác nhận trên Testnet.</p>
            </div>
          </div>
          <p className="activity-unavailable" role="status">
            Nguồn lịch sử chưa khả dụng. WhaleDEX chưa tải được bản ghi on-chain đã xác minh.
          </p>
        </section>
      </main>
    </SiteLayout>
  );
}
