import { SiteLayout, PageHeading } from '../../components/site-layout';

const guides = [
  {
    question: 'WhaleDEX hiện dùng mạng nào?',
    answer:
      'WhaleDEX hiện chỉ hỗ trợ Sui Testnet. SUI, DBUSDC và DEEP trong môi trường này là token thử nghiệm, không có giá trị tiền thật.',
  },
  {
    question: 'Lệnh Post-only hoạt động thế nào?',
    answer:
      'Post-only chỉ đặt lệnh khi lệnh có thể nằm chờ trên sổ lệnh. Nếu giá có thể khớp ngay, giao dịch sẽ bị từ chối thay vì khớp.',
  },
  {
    question: 'Tôi cần làm gì trước khi ký?',
    answer:
      'Kiểm tra mạng, chiều mua hoặc bán, giá, số lượng và phần xem lại trong ví. Chỉ xác nhận giao dịch bạn chủ động tạo.',
  },
] as const;

export default function HelpPage() {
  return (
    <SiteLayout active="help">
      <main id="main-content" className="container app-page help-page">
        <PageHeading
          title="Hướng dẫn & an toàn"
          description="Thông tin nhanh trước khi giao dịch trên Testnet."
        />
        <div className="faq-list">
          {guides.map((guide) => (
            <details key={guide.question} className="faq-item">
              <summary>
                <span>{guide.question}</span>
                <span className="faq-symbol" aria-hidden="true">
                  +
                </span>
              </summary>
              <p>{guide.answer}</p>
            </details>
          ))}
        </div>
      </main>
    </SiteLayout>
  );
}
