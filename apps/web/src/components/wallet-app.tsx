'use client';

import { DAppKitProvider } from '@mysten/dapp-kit-react';
import { dAppKit } from '../lib/dapp-kit';
import { env } from '../env';
import { WalletPanel } from './wallet-panel';
import { ConnectedPortfolio } from './connected-portfolio';
import { TradeDesk } from './trade-desk';
import { AssetsPortfolio } from './assets-portfolio';
import { useState } from 'react';
import type { WalletAppView } from './wallet-loader';
import type { MarketId } from '../lib/deepbook';

export default function WalletApp({
  view,
  marketId,
  onMarketChange,
}: {
  view: WalletAppView;
  marketId?: MarketId;
  onMarketChange?: (marketId: MarketId) => void;
}) {
  const [balanceVersion, setBalanceVersion] = useState(0);
  if (env.NEXT_PUBLIC_DEFAULT_SUI_NETWORK !== 'testnet') {
    return (
      <p role="alert">
        Giao dịch chỉ khả dụng trên Sui Testnet. Cấu hình ứng dụng đang dùng Mainnet.
      </p>
    );
  }
  return (
    <DAppKitProvider dAppKit={dAppKit}>
      {view === 'assets' ? (
        <>
          <AssetsPortfolio balanceVersion={balanceVersion} />
          <div className="trading-workspace">
            <TradeDesk
              view="funding"
              balanceVersion={balanceVersion}
              onConfirmed={() => setBalanceVersion((value) => value + 1)}
            />
          </div>
        </>
      ) : view !== 'terminal' && view !== 'trade' ? (
        <WalletPanel balanceRefreshVersion={balanceVersion} />
      ) : null}
      {view === 'funding' && <ConnectedPortfolio />}
      {view !== 'assets' && (
        <TradeDesk
          view={view}
          balanceVersion={balanceVersion}
          marketId={marketId}
          onMarketChange={onMarketChange}
          swapWallet={view === 'trade' ? <WalletPanel compact /> : undefined}
          onConfirmed={() => setBalanceVersion((value) => value + 1)}
        />
      )}
    </DAppKitProvider>
  );
}
