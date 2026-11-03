import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export default function TradePage() {
  return (
    <SiteLayout active="trade">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Giao dịch spot"
          description="SUI / DBUSDC · Sổ lệnh DeepBookV3 trên Sui Testnet."
        />
        <div id="wallet" className="trading-workspace terminal-workspace">
          <WalletLoader view="terminal" />
        </div>
      </main>
    </SiteLayout>
  );
}
