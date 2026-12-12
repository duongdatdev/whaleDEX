# Giao dịch Spot

## Đường đi

1. Mở **Trade** (`/trade`). Đây là bàn Spot dùng dữ liệu DeepBook trên Sui Testnet.
2. Chọn **Đặt lệnh** để tới biểu mẫu. Chọn cặp, **Mua** hoặc **Bán**, rồi chọn **Market**, **Limit** hoặc **Post-only**.
3. **Market** dùng giá bảo vệ và chỉ khớp ngay trong giới hạn đó. Phần chưa khớp bị hủy. Chọn mức **Trượt giá tối đa**, nhập số lượng rồi chọn **Xem lại lệnh IOC**.
4. **Limit** đặt giá và số lượng mong muốn. Lệnh có thể khớp ở giá đó hoặc tốt hơn. **Post-only** chỉ nằm chờ trên sổ lệnh, nếu có thể khớp ngay thì không tạo lệnh. Chọn thời hạn 1 giờ, 24 giờ hoặc 7 ngày, rồi chọn **Xem lại lệnh giới hạn**.
5. Kiểm tra giá, số lượng, phí DEEP và gas SUI trong bản xem lại. Sau đó chọn nút xác nhận để mở ví và ký.
6. Theo dõi kết quả dưới **Giao dịch của tôi**. Mở **Sổ lệnh & khớp** để xem book. Lệnh còn mở có thể được hủy sau bước xem lại và ký.

Market/Limit cần số dư khả dụng trong BalanceManager và SUI trong ví để trả gas. Nếu chưa có tài khoản, mở khu vực **Số dư**, tạo BalanceManager, rồi nạp token. Swap tại `/swap` là luồng riêng, lấy token trực tiếp từ ví. Người mới có thể bắt đầu ở `/help` để xem cách kết nối ví và nhận token Testnet.

## Phân biệt dữ liệu và trạng thái

| Trang/trạng thái            | Ý nghĩa                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| `/trade`                    | Bàn Spot dùng market và tài khoản Testnet. Mọi thao tác tài sản đều cần chữ ký ví.                |
| `/trade?mode=demo`          | Tham số này không bật demo. Trang vẫn mở bàn Spot Testnet và có thể yêu cầu chữ ký thật.          |
| Đang mô phỏng / bản xem lại | Kiểm tra transaction trước khi mở ví, chưa phải giao dịch đã gửi.                                 |
| Đã gửi / chưa rõ kết quả    | Kiểm tra digest và làm mới trạng thái. Không gửi lệnh trùng khi chưa biết giao dịch trước ra sao. |
| Đã xác nhận                 | Chain đã xác nhận. Đối chiếu digest và làm mới số dư/lệnh.                                        |

`DemoMarketChart` là component mô phỏng được kiểm tra riêng, không phải nội dung đang gắn vào route `/trade`. Test tự động dùng fixture, không phải bằng chứng giao dịch thật. Hiện chưa có lệnh Spot được ký và xác nhận bằng ví Testnet thật trong hồ sơ nghiệm thu. Release gate còn mở.

**Bằng chứng:** [Trade route](../../apps/web/src/app/trade/page.tsx), [biểu mẫu lệnh](../../apps/web/src/components/limit-order-form.tsx), [bàn giao dịch](../../apps/web/src/components/trade-desk.tsx), [component demo tách biệt](../../apps/web/src/components/demo-market-chart.tsx), [BalanceManager](../../apps/web/src/components/balance-manager-panel.tsx), [tests](../../apps/web/src/components/trade-desk.test.tsx), [roadmap](../DOCS.md).
