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
          <a href="#account-heading">Tài khoản giao dịch</a>
          <a href="#activity">Hoạt động</a>
        </nav>
        <section id="balances" className="asset-section" aria-labelledby="balances-title">
          <div className="funding-overview">
            <h2 id="balances-title">Số dư và tài khoản giao dịch</h2>
            <Link href="/help#get-testnet-tokens">Nhận token Testnet →</Link>
          </div>
          <div className="trading-workspace">
            <WalletLoader view="funding" />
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
            Lịch sử nạp, rút và giao dịch sẽ hiển thị khi có dữ liệu Testnet đã xác minh.
          </p>
        </section>
      </main>
    </SiteLayout>
  );
}
