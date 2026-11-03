import Link from 'next/link';
import { SiteLayout } from '../components/site-layout';

export default function Home() {
  return (
    <SiteLayout>
      <main id="main-content" className="container home-page">
        <div className="home-market-grid">
          <section className="home-intro" aria-labelledby="home-title">
            <div className="home-tide" aria-hidden="true">
              <svg viewBox="0 0 180 28" focusable="false">
                <path d="M1 16c24 0 22-12 44-12s22 21 45 21S112 7 135 7h44" />
              </svg>
            </div>
            <h1 id="home-title">Giao dịch spot trên Sui. Hiểu rõ trước khi ký.</h1>
            <p>
              WhaleDEX đưa sổ lệnh DeepBookV3 và thông tin giao dịch vào một giao diện tiếng Việt.
              Bạn giữ ví và tự ký mọi giao dịch.
            </p>
            <Link className="btn btn-primary" href="/trade">
              Bắt đầu giao dịch
            </Link>
            <Link className="btn btn-secondary" href="/trade?mode=demo">
              Xem Spot demo
            </Link>
            <p className="home-note">Sui Testnet · Token thử nghiệm, không có giá trị tiền thật.</p>
          </section>
          <aside className="home-pair" aria-label="Thị trường hiện có">
            <p className="pair-network">
              DeepBookV3 <span>Sui Testnet</span>
            </p>
            <h2>
              SUI <span>/</span> DBUSDC
            </h2>
            <dl className="ticket-summary">
              <div>
                <dt>Thị trường</dt>
                <dd>Spot</dd>
              </div>
              <div>
                <dt>Loại lệnh</dt>
                <dd>Market · Limit</dd>
              </div>
              <div>
                <dt>Thanh toán</dt>
                <dd>Ví Sui</dd>
              </div>
            </dl>
            <Link href="/trade#markets">Xem sổ lệnh →</Link>
          </aside>
        </div>
        <section className="home-pages">
          <nav aria-label="Các khu vực WhaleDEX">
            <Link href="/trade">Giao dịch</Link>
            <Link href="/markets">Thị trường</Link>
            <Link href="/orders">Lệnh của tôi</Link>
            <Link href="/assets">Tài sản</Link>
            <Link href="/swap">Swap</Link>
            <Link href="/help">Hướng dẫn</Link>
          </nav>
        </section>
      </main>
    </SiteLayout>
  );
}
