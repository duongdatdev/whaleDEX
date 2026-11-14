import Link from 'next/link';
import { SiteLayout, PageHeading } from '../../components/site-layout';
import styles from './help.module.css';

const guides = [
  {
    question: 'Market, Limit và Swap lấy tài sản từ đâu?',
    answer:
      'Market và Limit dùng tài sản đã nạp vào BalanceManager. Market khớp trong giới hạn giá bảo vệ và hủy phần còn lại. Swap đổi trực tiếp từ ví. SUI trong ví dùng để trả gas; DEEP dùng để trả phí giao dịch.',
  },
  {
    question: 'WhaleDEX hiện dùng mạng nào?',
    answer:
      'WhaleDEX hiện chỉ hỗ trợ Sui Testnet. SUI, DBUSDC và DEEP trong môi trường này là token thử nghiệm, không có giá trị tiền thật.',
  },
  {
    question: 'Lệnh Post-only hoạt động thế nào?',
    answer:
      'Post-only chỉ đặt lệnh khi lệnh có thể nằm chờ trên sổ lệnh. Nếu giá có thể khớp ngay, DeepBook không tạo lệnh chờ.',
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
        <div className={styles.layout}>
          <nav className={styles.index} aria-label="Mục lục hướng dẫn">
            <a href="#getting-started">Bắt đầu giao dịch</a>
            <a href="#get-testnet-tokens">Nhận token Testnet</a>
            <a href="#faq">Câu hỏi thường gặp</a>
            <Link href="/trade?mode=demo">Thử Trade demo</Link>
            <Link href="/swap?mode=demo">Thử Swap demo</Link>
          </nav>
          <div className={styles.content}>
            <ol id="getting-started" className="help-steps" aria-label="Bắt đầu giao dịch">
              <li>
                <strong>Kết nối ví</strong>
                <p>Chọn mạng Sui Testnet trong ví.</p>
                <Link href="/trade">Mở Trade</Link>
              </li>
              <li>
                <strong>Nhận token</strong>
                <p>SUI trả gas, DEEP trả phí và DBUSDC dùng để mua SUI.</p>
                <a href="#get-testnet-tokens">Nguồn token</a>
              </li>
              <li>
                <strong>Nạp và đặt lệnh</strong>
                <p>Nạp vào tài khoản giao dịch rồi chọn Market hoặc Limit.</p>
                <Link href="/assets#account-heading">Tài khoản giao dịch</Link>
              </li>
              <li>
                <strong>Kiểm tra kết quả</strong>
                <p>Mở lệnh và xem trạng thái xác nhận trên Explorer.</p>
                <Link href="/trade#open-orders">Giao dịch của tôi</Link>
              </li>
            </ol>
            <h2 id="faq" className="help-faq-title">
              Câu hỏi thường gặp
            </h2>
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
              <details id="get-testnet-tokens" className="faq-item">
                <summary>
                  <span>Nhận token Sui Testnet ở đâu?</span>
                  <span className="faq-symbol" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p>
                  Dùng Sui Faucet để nhận SUI trả gas. DBUSDC và DEEP không có faucet công khai; bạn
                  có thể tự mở form yêu cầu token của DeepBook Testnet. Form chỉ mở khi bạn nhấn
                  liên kết.
                </p>
                <p>
                  <a href="https://faucet.sui.io/?network=testnet" target="_blank" rel="noreferrer">
                    Sui Faucet ↗
                  </a>
                  {' · '}
                  <a href="https://tally.so/r/Xx102L" target="_blank" rel="noreferrer">
                    Form yêu cầu DBUSDC và DEEP ↗
                  </a>
                  {' · '}
                  <a
                    href="https://www.docs.sui.io/onchain-finance/deepbook/deepbookv3/fees-and-funding"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Hướng dẫn funding DeepBook ↗
                  </a>
                </p>
                <p>
                  Không nhập seed phrase hoặc private key vào form. Việc cấp token có thể không tức
                  thời.
                </p>
              </details>
            </div>
          </div>
        </div>
      </main>
    </SiteLayout>
  );
}
