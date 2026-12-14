# Phạm vi MVP WhaleDEX

## Kết quả cần đạt

Người dùng có thể kết nối ví Sui Testnet, xác minh thị trường DeepBookV3, xem thời điểm cập nhật dữ liệu, chuẩn bị và xem lại lệnh giao ngay, tự ký, theo dõi mã giao dịch đến khi có kết quả trên chuỗi, rồi đối chiếu số dư và lệnh. MVP chỉ hoàn tất sau khi đạt cổng phát hành trong [PRD](prd.md). Có mã nguồn hoặc test giả lập là chưa đủ.

## Trong phạm vi

- Chỉ dùng Sui Testnet. DeepBookV3 cung cấp sổ lệnh và khớp lệnh.
- Kết nối hoặc ngắt ví Sui bên ngoài WhaleDEX, đồng thời theo dõi đúng mạng và tài khoản.
- Danh sách thị trường được duyệt, loại tài sản, số dư, sổ lệnh và báo giá từ nguồn đã xác minh.
- Có luồng Swap đổi trực tiếp từ số dư ví với báo giá, mức nhận tối thiểu sau trượt giá, phí mạng và phần xem lại trước khi ký. Luồng này tách riêng với lệnh Market/Limit dùng tài khoản BalanceManager.
- Lệnh thị trường có giới hạn giá, lệnh giới hạn và lệnh chỉ làm lệnh tạo thanh khoản khi giao thức hỗ trợ, cùng lệnh còn mở, phần khớp và thao tác hủy.
- BalanceManager, nạp hoặc rút nếu cần cho luồng DeepBook, có phần xem lại và chữ ký của chủ ví.
- Lưu mã giao dịch, liên kết Explorer, lịch sử phù hợp và khôi phục trạng thái sau khi tải lại trang.
- Giao diện ưu tiên tiếng Việt, nêu rõ Testnet, tình trạng dữ liệu và khác biệt giữa số dư ví với tài khoản giao dịch.

## Không thuộc MVP

Predict, Earn, Staking, Referrals và Leaderboard chưa thuộc MVP giao dịch giao ngay. Đây là các hướng sau MVP có thể được ưu tiên theo lộ trình. Một số trang, bộ dựng giao dịch hoặc bản demo đã có trong mã nguồn. Điều đó không có nghĩa chúng đã được phát hành hoặc nghiệm thu bằng giao dịch thật. Sui Mainnet, EVM và nhiều mạng, cầu nối tài sản, sản phẩm đòn bẩy ngoài tích hợp Earn hiện có, farming, NFT, tiền pháp định, token WhaleDEX, thị trường tùy ý, AMM hoặc bộ khớp lệnh riêng chưa được phê duyệt. Lịch sử, bộ lập chỉ mục và biểu đồ nâng cao chỉ vào beta khi nguồn dữ liệu, cách phân trang, thời điểm cập nhật và cách xử lý lỗi nguồn được nghiệm thu.

Chi tiết trạng thái và giới hạn từng nhánh: [Predict](../features/predictions.md), [Earn](../features/earn.md), [Staking](../features/staking.md), [Referrals và Leaderboard](../features/community.md).

## Điều kiện chất lượng

- Khi cơ sở dữ liệu mất kết nối hoặc đang gặp lỗi, hiện thông báo đúng chức năng phụ thuộc kho dữ liệu bị tạm dừng. Giao dịch Sui vẫn dùng được nếu chuỗi và ví còn hoạt động.
- Khi thiếu giá của một hay nhiều tài sản, chỉ cộng phần đã định giá, đánh dấu tổng là chưa đầy đủ và cảnh báo/nêu tài sản chưa có giá. Nếu không định giá được phần nào thì hiện là chưa thể tính. Không trình bày như tổng hoàn chỉnh.
- Khi chưa rõ giao dịch đã được gửi hay chưa, giữ mã giao dịch trong lịch sử qua reload/đổi ví, cảnh báo không gửi lại và cho phép kiểm tra tiếp. Không tự gán là thất bại hay thành công. Người dùng có thể tiếp tục việc khác sau khi nhận cảnh báo rõ ràng, nhưng không được tạo lại thao tác đang chưa rõ kết quả nếu có nguy cơ gửi trùng.
- Không suy đoán trạng thái thị trường, số dư hoặc kết quả thành công từ dữ liệu mẫu, báo giá mô phỏng hay dữ liệu lưu tạm đã cũ.

## Nghiệm thu

Mọi yêu cầu chức năng và phi chức năng trong [PRD](prd.md) cần loại bằng chứng phù hợp. Hành vi xác định cần mã nguồn và test. Luồng tài sản cần giao dịch đã ký, mã giao dịch và kết quả trên chuỗi. Khả năng tiếp cận và tương thích cần được kiểm tra trên giao diện thực tế. Dữ liệu trực tiếp không được thay bằng dữ liệu mẫu. Trạng thái và khoảng trống hiện tại nằm trong [ghi nhận Testnet](../testing/testnet-verification.md).
