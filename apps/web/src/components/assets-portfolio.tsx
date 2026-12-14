'use client';

import { useCurrentAccount, useCurrentClient, useCurrentNetwork } from '@mysten/dapp-kit-react';
import type { PortfolioWallet } from '@whaledex/shared';
import { useState } from 'react';
import { ConnectedPortfolio } from './connected-portfolio';
import { WalletPanel } from './wallet-panel';
import { WalletBalances } from './wallet-balances';
import styles from '../app/assets/portfolio.module.css';

export function AssetsPortfolio({ balanceVersion = 0 }: { balanceVersion?: number }) {
  const account = useCurrentAccount();
  const client = useCurrentClient();
  const network = useCurrentNetwork();
  const owner =
    network === 'testnet' && account?.chains.includes('sui:testnet') ? account.address : undefined;
  const [portfolioWallet, setPortfolioWallet] = useState<PortfolioWallet>();
  const valuation =
    owner && portfolioWallet?.owner === owner ? portfolioWallet.valuation : undefined;
  const [query, setQuery] = useState('');
  const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 });
  const valueLabel = !owner
    ? '— DBUSDC'
    : valuation?.totalAssets === 0
      ? '0 DBUSDC'
      : valuation && valuation.valuedAssets > 0
        ? `${valuation.valuedAssets === valuation.totalAssets ? '' : '≈ '}${number.format(valuation.partialValue)} DBUSDC`
        : 'Chưa định giá được';

  return (
    <>
      <section className={styles.hero} aria-label="Tổng quan tài sản">
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>
            <i aria-hidden="true" /> SUI TESTNET · VÍ TỰ LƯU KÝ
          </span>
          <p className={styles.valueLabel}>Giá trị tài sản trong ví</p>
          <p className={styles.totalValue} aria-live="polite">
            {valueLabel}
          </p>
          <p className={styles.heroNote}>
            {owner
              ? valuation?.totalAssets === 0
                ? 'Định giá theo dữ liệu Testnet mới nhất.'
                : valuation && valuation.valuedAssets > 0
                  ? valuation.valuedAssets === valuation.totalAssets
                    ? 'Định giá theo dữ liệu Testnet mới nhất.'
                    : `Định giá một phần · ${valuation.valuedAssets}/${valuation.totalAssets} token có giá tham chiếu.`
                  : 'Chưa có đủ dữ liệu giá Testnet để định giá tài sản.'
              : account
                ? 'Chuyển ví sang Sui Testnet để xem tài sản.'
                : 'Kết nối ví Sui để xem và quản lý tài sản.'}
          </p>
          <WalletPanel compact balanceRefreshVersion={balanceVersion} />
        </div>
        <WhaleIllustration />
      </section>

      <section className={styles.assetsPanel} aria-labelledby="asset-list-title">
        <div className={styles.assetHeading}>
          <h2 id="asset-list-title">Danh mục token</h2>
          <label className={styles.search}>
            <span className={styles.searchIcon} aria-hidden="true">
              ⌕
            </span>
            <span className={styles.srOnly}>Tìm token</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm token"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Xóa tìm kiếm">
                ×
              </button>
            )}
          </label>
        </div>
        <WalletBalances
          key={owner ?? 'disconnected'}
          owner={owner}
          client={client}
          refreshVersion={balanceVersion}
          assetsView
          query={query}
        />
      </section>

      {owner ? (
        <div className={styles.activity}>
          <ConnectedPortfolio onValuation={setPortfolioWallet} />
        </div>
      ) : null}
    </>
  );
}

function WhaleIllustration() {
  const contours = Array.from({ length: 12 }, (_, index) => {
    const t = index / 12;
    return `M84 64 C${176 - 48 * t} ${58 + 30 * t} ${246 - 121 * t} ${79 + 57 * t} ${280 - 91 * t} ${134 + 20 * t} Q${280 - 30 * t} ${160 + 22 * t} ${280 - 27 * t} 234`;
  });
  return (
    <div className={styles.illustration} aria-hidden="true">
      <svg viewBox="0 0 560 340" role="presentation" focusable="false">
        <defs>
          <linearGradient id="whaleLine" x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#7de8e1" />
            <stop offset="1" stopColor="#5b9ef5" />
          </linearGradient>
          <linearGradient id="seaLine" x1="0" x2="1">
            <stop stopColor="#74e4d3" stopOpacity=".05" />
            <stop offset=".5" stopColor="#74e4d3" stopOpacity=".62" />
            <stop offset="1" stopColor="#61a9f8" stopOpacity=".08" />
          </linearGradient>
          <linearGradient id="tailFill" x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#61d8c8" stopOpacity=".24" />
            <stop offset="1" stopColor="#477ecb" stopOpacity=".04" />
          </linearGradient>
        </defs>
        <g>
          <path
            d="M280 134 C246 79 176 58 84 64 C129 88 125 136 189 154 C237 168 250 188 253 234 L280 234 Z"
            fill="url(#tailFill)"
            stroke="#69d8ce"
            strokeOpacity=".78"
            strokeWidth="1.2"
          />
          {contours.map((d, i) => (
            <path
              key={i}
              d={d}
              fill="none"
              stroke="url(#whaleLine)"
              strokeOpacity={0.46 - i * 0.018}
              strokeWidth=".7"
            />
          ))}
        </g>
        <g transform="translate(560 0) scale(-1 1)">
          <path
            d="M280 134 C246 79 176 58 84 64 C129 88 125 136 189 154 C237 168 250 188 253 234 L280 234 Z"
            fill="url(#tailFill)"
            stroke="#69d8ce"
            strokeOpacity=".78"
            strokeWidth="1.2"
          />
          {contours.map((d, i) => (
            <path
              key={`mirror-${i}`}
              d={d}
              fill="none"
              stroke="url(#whaleLine)"
              strokeOpacity={0.46 - i * 0.018}
              strokeWidth=".7"
            />
          ))}
        </g>
        <path
          d="M0 233c62-15 93 17 156 6s88-34 153-12 105 25 151 8 73-22 100-8M0 252c71-14 106 15 165 6s88-26 148-8 104 22 153 8 68-17 94-7M0 273c78-12 119 11 181 6s84-19 143-6 98 17 149 6 63-12 87-5"
          fill="none"
          stroke="url(#seaLine)"
          strokeWidth="1.2"
        />
        <path
          d="M0 292c68-7 115 7 185 3s113-12 173-4 126 11 202 1M0 311c83-4 138 5 219 1s124-8 190-2 103 6 151 1"
          fill="none"
          stroke="url(#seaLine)"
          strokeOpacity=".4"
          strokeWidth=".8"
        />
        <g fill="#8ce7dc">
          <circle cx="258" cy="97" r="1.4" />
          <circle cx="302" cy="97" r="1.4" />
          <circle cx="235" cy="111" r=".9" />
          <circle cx="325" cy="111" r=".9" />
          <circle cx="269" cy="76" r=".8" />
          <circle cx="291" cy="76" r=".8" />
        </g>
      </svg>
    </div>
  );
}
