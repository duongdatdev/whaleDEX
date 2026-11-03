import Link from 'next/link';
import type { ReactNode } from 'react';
import { WalletControlLoader } from './wallet-control-loader';
import { productPreviews } from '../lib/product-previews';

const pages = [
  { href: '/trade', label: 'Spot', id: 'trade' },
  { href: '/swap', label: 'Swap', id: 'swap' },
  { href: '/alerts', label: 'Cảnh báo', id: 'alerts' },
  { href: '/assets', label: 'Tài sản', id: 'assets' },
  { href: '/help', label: 'Hướng dẫn', id: 'help' },
] as const;

const previewLinks = productPreviews.map(({ slug, title }) => ({
  href: '/' + slug,
  id: slug,
  label: title,
}));
const productLinks = new Map(previewLinks.map((page) => [page.id, page]));
const primaryLinks = [pages[0], pages[1], productLinks.get('outcomes')!, pages[3]];
const exploreLinks = ['leaderboard', 'vaults', 'earn', 'staking'].map((id) =>
  productLinks.get(id)!,
);
const moreLinks = [
  pages[2],
  ...['explorer', 'referrals', 'subAccounts', 'announcements'].map((id) => productLinks.get(id)!),
  pages[4],
];

export function SiteLayout({
  active,
  demo = false,
  children,
}: {
  active?: string;
  demo?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung chính
      </a>
      <div className="testnet-banner" role="region" aria-label="Môi trường thử nghiệm">
        <strong>{demo ? 'DEMO' : 'Sui Testnet'}</strong>
        <span>
          {demo
            ? 'Dữ liệu giả lập · Không kết nối ví hoặc gửi lệnh'
            : 'Token thử nghiệm không có giá trị thật · Không dùng tiền thật'}
        </span>
      </div>
      <header className="app-header">
        <div className="container header-inner">
          <Link className="brand-group" href="/" aria-label="Trang chủ WhaleDEX">
            <span className="brand-monogram" aria-hidden="true">
              <svg viewBox="0 0 36 20" focusable="false">
                <path d="M1 11c5 0 5-7 10-7s5 12 10 12 5-8 10-8h4" />
                <circle cx="34" cy="8" r="1.5" />
              </svg>
            </span>
            <span className="brand-name">WhaleDEX</span>
          </Link>
          <nav className="primary-nav" aria-label="Điều hướng chính">
            {primaryLinks.map((page) => (
              <Link
                key={page.id}
                className="nav-link"
                href={page.href}
                aria-current={active === page.id ? 'page' : undefined}
              >
                {page.label}
              </Link>
            ))}
            <button type="button" className="nav-more" popoverTarget="explore-menu">
              Khám phá ▾
            </button>
            <div popover="auto" id="explore-menu" className="tools-menu">
              {exploreLinks.map((page) => (
                <Link
                  key={page.id}
                  href={page.href}
                  aria-current={active === page.id ? 'page' : undefined}
                >
                  {page.label}
                </Link>
              ))}
            </div>
            <button type="button" className="nav-more" popoverTarget="tools-menu">
              Thêm ▾
            </button>
            <div popover="auto" id="tools-menu" className="tools-menu">
              {moreLinks.map((page) => (
                <Link
                  key={page.id}
                  href={page.href}
                  aria-current={active === page.id ? 'page' : undefined}
                >
                  {page.label}
                </Link>
              ))}
              <a href="https://docs.sui.io">Tài liệu Sui</a>
            </div>
          </nav>
          {demo ? (
            <Link className="btn btn-header" href="/trade">
              Về Sui Testnet
            </Link>
          ) : (
            <WalletControlLoader />
          )}
        </div>
      </header>
      {children}
      <footer className="app-footer">
        <div className="container footer-inner">
          <div>
            <div className="footer-brand">WhaleDEX</div>
            <p>Spot DEX không lưu ký trên Sui Testnet, chạy trên sổ lệnh DeepBookV3.</p>
          </div>
          <div className="footer-links">
            {pages.map((page) => (
              <Link key={page.id} href={page.href}>
                {page.label}
              </Link>
            ))}
            <a href="https://docs.sui.io" target="_blank" rel="noopener noreferrer">
              Tài liệu Sui
            </a>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© 2026 WhaleDEX</span>
          <span>Chỉ dành cho Sui Testnet</span>
        </div>
      </footer>
    </div>
  );
}

export function PageHeading({
  title,
  description,
  level = 1,
}: {
  title: string;
  description: string;
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div className="page-heading">
      <Heading>{title}</Heading>
      <p>{description}</p>
    </div>
  );
}
