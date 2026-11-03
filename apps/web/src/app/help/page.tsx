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
    question: 'Số dư trong ví và tài khoản giao dịch khác nhau thế nào?',
    answer:
      'Số dư trong ví vẫn thuộc quyền kiểm soát của ví. Tài sản nạp vào BalanceManager nằm trong tài khoản giao dịch on-chain cho đến khi bạn rút; số dư khả dụng, đã khóa và đã quyết toán có thể khác nhau.',
  },
  {
    question: 'Tôi cần làm gì trước khi ký?',
    answer:
      'Kiểm tra mạng Sui Testnet, chiều mua hoặc bán, số lượng, mức nhận tối thiểu, phí và phần xem lại trong ví. Chỉ xác nhận giao dịch bạn chủ động tạo; trạng thái đã gửi khác với đã xác nhận on-chain.',
  },
] as const;

export default function HelpPage() {
  return (
    <SiteLayout active="help">
      <main id="main-content" className="container app-page help-page">
        <PageHeading
          title="Hướng dẫn"
          description="Cách dùng WhaleDEX trên Sui Testnet và kiểm tra giao dịch trước khi ký."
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
