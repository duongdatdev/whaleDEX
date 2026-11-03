import Link from 'next/link';
import type { ReactNode } from 'react';

const pages = [
  { href: '/trade', label: 'Giao dịch', id: 'trade' },
  { href: '/markets', label: 'Thị trường', id: 'markets' },
  { href: '/orders', label: 'Lệnh của tôi', id: 'orders' },
  { href: '/help', label: 'Hướng dẫn', id: 'help' },
] as const;

export function SiteLayout({
  active,
  children,
}: {
  active?: (typeof pages)[number]['id'];
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung chính
      </a>
      <div className="testnet-banner" role="region" aria-label="Môi trường thử nghiệm">
        <strong>Sui Testnet</strong>
        <span>Token thử nghiệm không có giá trị thật · Không dùng tiền thật</span>
      </div>
      <header className="app-header">
        <div className="container header-inner">
          <Link className="brand-group" href="/" aria-label="Trang chủ WhaleDEX">
            <span className="brand-monogram" aria-hidden="true">
              W
            </span>
            <span className="brand-name">WhaleDEX</span>
            <span className="network-label">Sui Testnet</span>
          </Link>
          <nav className="primary-nav" aria-label="Điều hướng chính">
            {pages.map((page) => (
              <Link
                key={page.id}
                className="nav-link"
                href={page.href}
                aria-current={active === page.id ? 'page' : undefined}
              >
                {page.label}
              </Link>
            ))}
          </nav>
          <Link className="btn btn-header" href="/trade#wallet">
            Ví Sui
          </Link>
        </div>
      </header>
      {children}
      <footer className="app-footer">
        <div className="container footer-inner">
          <div>
            <div className="footer-brand">WhaleDEX</div>
            <p>Sàn giao dịch spot không lưu ký trên Sui Testnet.</p>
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
