# Tầm nhìn sản phẩm WhaleDEX

WhaleDEX hướng tới một nền tảng tài chính Web3 dễ hiểu với người mới và đủ sâu cho người giao dịch chuyên nghiệp. Sàn giao dịch phi tập trung (DEX) giao dịch giao ngay là năng lực cốt lõi: người dùng tự giữ tài sản, hiểu giao dịch trước khi ký và có thể kiểm tra trạng thái trực tiếp trên chuỗi. Sau MVP, định hướng sản phẩm mở rộng theo từng bước sang Predict, Earn, Staking, Referrals và Leaderboard. Mỗi sản phẩm có phạm vi và bằng chứng riêng, tách biệt với giao dịch giao ngay.

## Người dùng và giá trị

- Người mới cần giải thích rõ mạng, tài sản, giá, phí, số lượng và tác động giao dịch. Giao diện tránh thuật ngữ hoặc số liệu khó kiểm chứng.
- Người dùng chuyên sâu cần dữ liệu thị trường có nguồn, sổ lệnh, loại lệnh, trạng thái khớp và lịch sử có độ phủ minh bạch.
- Cả hai nhóm tự giữ quyền ký, thấy rõ Testnet hay Mainnet và biết dữ liệu nào được đọc trực tiếp từ chuỗi, dữ liệu nào được tổng hợp.

Đây là định hướng thiết kế, không phải bằng chứng về nhu cầu đã được nghiên cứu. WhaleDEX không cam kết lợi nhuận, thanh khoản, khả năng khớp hay mức độ an toàn tuyệt đối.

## Nguyên tắc sản phẩm

1. Không lưu ký: chỉ ví người dùng ký giao dịch tài sản.
2. Có thể kiểm chứng: Sui/DeepBook là nguồn sự thật về trạng thái và quyết toán.
3. Nói rõ điều chưa biết: dữ liệu cũ, giá còn thiếu, lịch sử chưa đầy đủ và giao dịch chưa rõ kết quả phải được giữ nguyên trạng thái.
4. Học qua hành động: phần xem lại lệnh giải thích nội dung và rủi ro ngay trước khi ký.
5. Mở rộng theo bằng chứng: MVP là Sui Testnet/DeepBookV3. Predict, Earn, Staking, Referrals và Leaderboard là các hướng sau MVP. Mainnet, mạng khác, cầu nối tài sản và sản phẩm đòn bẩy cần quyết định, đánh giá rủi ro và cổng phát hành riêng.

## Hành trình người dùng dự kiến

- **Người mới:** mở ứng dụng và nhận biết rõ đang ở Testnet, rồi kết nối ví và chọn thị trường đã xác minh. Người này xem số dư, giá ước tính, phí và giới hạn lệnh, đọc phần giải thích trước khi ký, rồi theo dõi mã giao dịch, kết quả trên chuỗi và số dư mới. Nếu thiếu tài sản, giá hoặc kết quả giao dịch, ứng dụng chỉ rõ phần còn thiếu.
- **Người giao dịch chuyên sâu:** chọn thị trường và xem sổ lệnh cùng thời điểm cập nhật. Người này đặt lệnh giới hạn hoặc chỉ làm lệnh tạo thanh khoản (post-only), xem bước giá, khối lượng, phí và số dư khả dụng, rồi ký. Sau đó họ theo dõi lệnh còn mở, phần đã khớp, việc hủy lệnh và lịch sử cùng nguồn dữ liệu. Số liệu mô phỏng hoặc cũ phải có nhãn riêng.

Đây là hai hành trình mục tiêu để thiết kế và kiểm chứng, chưa phải kết quả nghiên cứu hoặc nghiệm thu với người dùng thật. Sau MVP, các nhánh Predict, Earn, Staking, Referrals và Leaderboard được xem xét theo [lộ trình](roadmap.md). Trang hoặc bản demo đang có không tự động đạt điều kiện phát hành.

Đặc tả MVP chuẩn: [PRD](prd.md). Phạm vi phát hành: [MVP scope](mvp-scope.md).
