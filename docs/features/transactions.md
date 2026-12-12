# Theo dõi giao dịch

## Tìm trạng thái

1. Sau khi ký Swap, lệnh Spot, nạp, rút hoặc hủy lệnh, xem thông báo trên trang thao tác.
2. Ở Trade, mở phần **Giao dịch của tôi** để xem digest, trạng thái và liên kết Explorer.
3. Nếu giao dịch chưa rõ kết quả, chọn kiểm tra trạng thái hoặc mở mã giao dịch trên Explorer. Giao diện giữ lịch sử và chặn gửi trùng theo mặc định.
4. Nếu đã cân nhắc rủi ro, có thể chọn **Tiếp tục dù có nguy cơ gửi trùng**. Giao dịch cũ vẫn được giữ để tiếp tục tra cứu.

`/orders` là đường dẫn cũ và chuyển về `/trade#account-heading`. Một số hoạt động được lưu phía trình duyệt hoặc qua dịch vụ lịch sử. Lịch sử này có thể chưa đầy đủ. Sui/DeepBook mới là nguồn xác nhận tài sản và lệnh.

| Trạng thái trên giao diện | Ý nghĩa và bước tiếp theo                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Chờ ký                    | Ví chưa hoàn tất yêu cầu ký.                                                                                                 |
| Đã gửi                    | Có mã giao dịch, mạng lưới chưa xác nhận. Tiếp tục theo dõi.                                                                 |
| Đã xác nhận               | Mạng lưới xác nhận giao dịch. Đối chiếu mã và làm mới dữ liệu liên quan.                                                     |
| Thất bại                  | Mạng lưới báo giao dịch thất bại. Kiểm tra lý do trước khi thử lại.                                                          |
| Bị từ chối                | Người dùng từ chối trong ví. Giao dịch chưa được gửi.                                                                        |
| Chưa rõ                   | Chưa xác định được kết quả. Tra mã trước. Có thể chọn tiếp tục dù có nguy cơ gửi trùng, trong khi vẫn giữ mã cũ để theo dõi. |

Lỗi lưu lịch sử hoặc lỗi máy chủ không chứng minh giao dịch trên mạng lưới thất bại. Đổi ví không nên làm mất khả năng tra cứu giao dịch đã gửi. Chưa có mã giao dịch được ghi nhận trong hồ sơ nghiệm thu bằng ví thật.

**Bằng chứng:** [Transaction hook](../../apps/web/src/components/use-trading-transaction.ts), [history helper](../../apps/web/src/lib/transaction-history.ts), [history tests](../../apps/web/src/lib/transaction-history.test.ts), [status route](../../apps/web/src/app/api/transaction-status/[digest]/route.ts).
