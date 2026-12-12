# Swap từ ví

**Đường đi.** Header Swap → `/swap`; chọn cặp SUI/DBUSDC, nhập lượng và chiều đổi → lấy quote → xem lại lượng nhận tối thiểu, price impact, phí, gas và thời hạn → ký bằng ví Sui. Swap sử dụng tài sản trong ví trực tiếp, không cần nạp BalanceManager. Nút Tài sản và Bàn giao dịch dẫn tới `/assets` và `/trade`.

**Trạng thái giao dịch.** Quote là mô phỏng có hạn dùng, không phải cam kết khớp. Account/network đổi hoặc quote stale cần lấy quote mới. Ký bị từ chối, gửi thất bại, submitted và confirmed là các trạng thái riêng; chỉ confirmed sau khi chain xác nhận mới được báo thành công. Digest được giữ để tra cứu sau reload; unknown cần tra digest, không gửi lặp mù quáng.

**Cảnh báo/nghiệm thu.** Kiểm tra Testnet, chiều, số lượng, min output, tác động giá, phí DEEP và gas trong review lẫn wallet. Thiếu số dư, thanh khoản, RPC hoặc dữ liệu mới sẽ chặn/hiện lỗi. Pool/quote có [bằng chứng read-only](../testing/testnet-verification.md); test tự động dùng fixture. Chưa có bằng chứng giao dịch swap đã ký/xác nhận bằng ví thật; WHA-10 còn In Progress.

**Bằng chứng.** [Swap page](../../apps/web/src/app/swap/page.tsx), [client](../../apps/web/src/app/swap/swap-page-client.tsx), [trade flow](../../apps/web/src/components/trade-desk.tsx), [component tests](../../apps/web/src/app/swap/swap-page-client.test.tsx), [verification status](../testing/testnet-verification.md).
