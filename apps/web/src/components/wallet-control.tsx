'use client';

import { useCurrentAccount, useCurrentNetwork } from '@mysten/dapp-kit-react';
import { ConnectButton } from '@mysten/dapp-kit-react/ui';
import { dAppKit } from '../lib/dapp-kit';
import styles from './wallet-control.module.css';

export function WalletControl() {
  const account = useCurrentAccount({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  const wrongNetwork =
    account && (network !== 'testnet' || !account.chains.includes('sui:testnet'));

  return (
    <div className={styles.root}>
      <ConnectButton instance={dAppKit}>
        <span>Kết nối ví</span>
      </ConnectButton>
      {wrongNetwork && (
        <span className={styles.warning} role="status">
          Chọn tài khoản Sui Testnet trong ví
        </span>
      )}
    </div>
  );
}
