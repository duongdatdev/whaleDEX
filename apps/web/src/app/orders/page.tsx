import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export default function OrdersPage() {
  return (
    <SiteLayout active="orders">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Lệnh của tôi"
          description="Đặt lệnh Limit hoặc Post-only và theo dõi lệnh mở trên Testnet."
        />
        <div className="trading-workspace">
          <WalletLoader view="orders" />
        </div>
      </main>
    </SiteLayout>
  );
}
