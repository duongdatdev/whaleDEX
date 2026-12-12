# Tầm nhìn sản phẩm WhaleDEX

WhaleDEX hướng tới một nền tảng tài chính Web3 dễ hiểu với người mới và đủ sâu cho người giao dịch chuyên nghiệp. DEX spot là năng lực cốt lõi: người dùng tự giữ tài sản, hiểu giao dịch trước khi ký và có thể kiểm tra trạng thái trực tiếp trên chain.

## Người dùng và giá trị

- Người mới cần giải thích rõ network, token, giá, phí, số lượng và hậu quả giao dịch; không bị ép dùng thuật ngữ hoặc số liệu khó kiểm chứng.
- Người dùng chuyên sâu cần market data có nguồn, order book, loại lệnh, trạng thái khớp và lịch sử có độ phủ minh bạch.
- Cả hai nhóm cần tự giữ quyền ký, thấy rõ Testnet/Mainnet, biết dữ liệu nào on-chain và dữ liệu nào được tổng hợp.

Đây là định hướng thiết kế, không phải bằng chứng về nhu cầu đã được nghiên cứu. WhaleDEX không cam kết lợi nhuận, thanh khoản, khả năng khớp hay mức độ an toàn tuyệt đối.

## Nguyên tắc sản phẩm

1. Non-custodial: chỉ ví người dùng ký giao dịch tài sản.
2. Có thể kiểm chứng: Sui/DeepBook là nguồn sự thật cho state và settlement.
3. Nói rõ điều chưa biết: dữ liệu stale, thiếu giá, history thiếu độ phủ và giao dịch unknown phải được giữ nguyên trạng thái.
4. Học qua hành động: review giải thích intent và rủi ro ngay trước khi ký.
5. Tăng phạm vi theo bằng chứng: MVP là Sui Testnet/DeepBookV3; network, sản phẩm tài chính và tài sản khác cần quyết định, threat model và release gate riêng.

## Hướng dài hạn

Nền tảng có thể mở rộng từ DEX spot sang phân tích danh mục, công cụ quản lý rủi ro, trải nghiệm học tập và các dịch vụ Web3 khác khi có nhu cầu được xác minh. Các nhánh này chưa thuộc MVP hoặc được phê duyệt triển khai. Tham khảo [lộ trình](roadmap.md) để biết ranh giới cụ thể.

Đặc tả MVP chuẩn: [PRD](prd.md). Phạm vi phát hành: [MVP scope](mvp-scope.md).
