import Link from 'next/link';
import { PageHeading, SiteLayout } from '../components/site-layout';

export default function Home() {
  return (
    <SiteLayout>
      <main id="main-content" className="container home-page">
        <section className="home-intro" aria-labelledby="home-title">
          <p className="home-kicker">Spot DEX · Sui Testnet</p>
          <h1 id="home-title">Giao dịch qua sổ lệnh DeepBookV3.</h1>
          <p>Khám phá thị trường, đổi token và quản lý lệnh từ các trang riêng của WhaleDEX.</p>
          <Link className="btn btn-primary" href="/trade">
            Mở giao dịch
          </Link>
        </section>
        <section className="home-pages" aria-labelledby="pages-title">
          <PageHeading title="Đi đến" description="Chọn khu vực bạn muốn sử dụng." level={2} />
          <nav aria-label="Các khu vực WhaleDEX">
            <Link href="/trade">
              <strong>Giao dịch</strong>
              <span>Đổi SUI và DBUSDC trên Testnet</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/markets">
              <strong>Thị trường</strong>
              <span>Xem sổ lệnh và thông số pool</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/orders">
              <strong>Lệnh của tôi</strong>
              <span>Đặt Limit/Post-only và quản lý lệnh mở</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/help">
              <strong>Hướng dẫn</strong>
              <span>Tìm hiểu mạng Testnet và cách ký an toàn</span>
              <span aria-hidden="true">→</span>
            </Link>
          </nav>
        </section>
      </main>
    </SiteLayout>
  );
}
