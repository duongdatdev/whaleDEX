import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export default function TradePage() {
  return (
    <SiteLayout active="trade">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Giao dịch"
          description="Đổi SUI và DBUSDC qua DeepBookV3 trên Sui Testnet."
        />
        <div id="wallet" className="trading-workspace">
          <WalletLoader view="trade" />
        </div>
      </main>
    </SiteLayout>
  );
}
