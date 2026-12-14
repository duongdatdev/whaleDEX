# Sui Testnet và DeepBookV3

## Xác định tài sản

Đối chiếu [cấu hình mạng](../../packages/shared/src/sui-networks.ts), [client Sui](../../apps/web/src/lib/sui-client.ts) và [danh mục thị trường](../../apps/web/src/lib/deepbook.ts). Cặp giao dịch được chọn từ danh sách cho phép. Định danh dựa trên mạng, package, pool và loại token đầy đủ. Hai token cùng ký hiệu có thể là tài sản khác nhau.

[SDK web](../../apps/web/package.json) cung cấp `testnetCoins` và `testnetPools`. Đối chiếu riêng [phiên bản ở API](../../apps/api/package.json) khi đổi SDK. [Script Testnet](../../apps/web/scripts/verify-testnet.mjs) đọc registry, kiểm tra package, loại pool và decimals. Kết quả chỉ phản ánh mạng tại thời điểm đọc.

| Token                | Chữ số thập phân | Một token tính theo đơn vị nhỏ nhất |
| -------------------- | ---------------: | ----------------------------------: |
| SUI, WAL             |                9 |                       1 000 000 000 |
| DBUSDC, DEEP, DBUSDT |                6 |                           1 000 000 |
| DBTC                 |                8 |                         100 000 000 |

[Schema dùng chung](../../packages/shared/src/accounts.ts) định nghĩa độ chính xác. [parseUnits](../../apps/web/src/lib/amounts.ts) nhận dấu chấm hoặc phẩy, chuyển sang `bigint` và từ chối lượng bằng 0, vượt u64 hoặc có quá nhiều chữ số thập phân.

## Hai cơ chế bảo vệ giá

- **Swap trực tiếp từ ví.** [minimumOutput](../../apps/web/src/lib/deepbook.ts) tính `floor(output × (10000 − bps) / 10000)`. Với đầu ra mô phỏng 1 000 000 đơn vị và mức trượt giá 50 điểm cơ bản (0,5%), lượng tối thiểu là 995 000 đơn vị. Báo giá gắn với ví, cặp và hạn 30 giây. Kết quả tính bằng 0 bị từ chối.
- **Market trên tài khoản giao dịch.** [protectedMarketPrice](../../apps/web/src/lib/deepbook-orders.ts) dùng mức 10, 50 hoặc 100 điểm cơ bản. Giá mua làm tròn xuống theo bước giá, giá bán làm tròn lên để giữ giới hạn đã chọn. Lệnh IOC khớp phần có thể thực hiện ngay và hủy phần dư. Kiểm tra thêm bước khối lượng và lượng tối thiểu của pool. Xem [kiểm thử hai chiều](../../apps/web/src/lib/deepbook-orders.test.ts).

Ngân sách gas trong mã là 100 000 000 MIST (0,1 SUI). Với Swap dùng SUI đầu vào, kiểm tra số dư gồm cả đầu vào và phần dành cho gas. Ước tính gas lấy chi phí tính toán cộng lưu trữ trừ phần hoàn trả, tối thiểu bằng 0. Chi phí cuối cùng cần đối chiếu kết quả thực thi.

## Ký và phục hồi

Web dựng và mô phỏng giao dịch. Người dùng xem lại rồi ký bằng ví. Khi thao tác với [BalanceManager](balance-manager.md), xác minh package, loại đối tượng và chủ sở hữu. API không thu khóa và không ký thay.

Sau khi gửi, giữ mã giao dịch theo ví và mạng để [tra cứu lại](../features/transactions.md). Nếu không xác nhận được, hiển thị cảnh báo trước khi cho phép tiếp tục và giữ bản ghi cũ. Khi trình duyệt không cho ghi bộ nhớ, người dùng cần giữ mã để có thể đối chiếu sau khi đóng trang. Xem [điều kiện nghiệm thu](../testing/testnet-verification.md).
