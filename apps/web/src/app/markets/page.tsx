import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export default function MarketsPage() {
  return (
    <SiteLayout active="markets">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Thị trường"
          description="Sổ lệnh và thông số pool được đọc từ Sui Testnet."
        />
        <div className="trading-workspace">
          <WalletLoader view="markets" />
        </div>
      </main>
    </SiteLayout>
  );
}
