import Link from 'next/link';
import { SiteLayout } from '../components/site-layout';

export default function NotFound() {
  return (
    <SiteLayout>
      <main id="main-content" className="container app-page missing-page">
        <h1>Không tìm thấy trang</h1>
        <p>Kiểm tra lại địa chỉ hoặc mở bàn giao dịch Spot.</p>
        <Link href="/trade" className="btn btn-primary">
          Mở Spot
        </Link>
      </main>
    </SiteLayout>
  );
}
