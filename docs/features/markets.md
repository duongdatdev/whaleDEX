# Thị trường

## Cách xem

1. Mở **Trade** (`/trade`) rồi chọn **Sổ lệnh & khớp** trên thanh điều hướng khu vực.
2. Chọn cặp giao dịch trong biểu mẫu. Các cặp đến từ danh sách DeepBook SDK đã cấu hình.
3. Xem bid, ask, lệnh gần nhất và thời điểm cập nhật. Dùng nút làm mới để đọc lại.

`/markets` là đường dẫn cũ và chuyển tới `/trade#markets`. Dữ liệu trên Trade được đọc trực tiếp từ Sui Testnet/DeepBookV3. Tham số `/trade?mode=demo` không bật mô phỏng. Trang vẫn hiển thị bàn Spot thật.

| Trạng thái         | Cách hiểu                                                            |
| ------------------ | -------------------------------------------------------------------- |
| Đang tải hoặc rỗng | Chưa có dữ liệu dùng được. Không suy đoán giá hay khối lượng.        |
| Dữ liệu cũ         | Có thể xem để tham khảo nhưng không dùng để ký lệnh.                 |
| Lỗi đọc market     | Làm mới khi kết nối hoạt động. Dữ liệu cũ không được xem là giá mới. |

Pool và báo giá mô phỏng đã được kiểm tra chỉ đọc trong [bằng chứng Testnet](../testing/testnet-verification.md). Thanh khoản và giá thay đổi theo mạng lưới. Báo giá mô phỏng không chứng minh lệnh sẽ khớp.

**Bằng chứng:** [Trade desk](../../apps/web/src/components/trade-desk.tsx), [DeepBook adapter](../../apps/web/src/lib/deepbook.ts), [market panels](../../apps/web/src/components/spot-market-panels.tsx), [tests](../../apps/web/src/components/spot-market-panels.test.tsx).
