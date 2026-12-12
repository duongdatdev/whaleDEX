# Chạy WhaleDEX trên máy cá nhân

Dùng Node.js 24 và pnpm 11.19.0 theo [package.json](../../package.json). Chạy lệnh tại thư mục gốc. Cần mạng để tải gói, phông chữ lúc build và đọc Sui Testnet.

## Khởi động nhanh

```powershell
pnpm install --frozen-lockfile
pnpm --filter @whaledex/shared build
pnpm dev
```

Mở [Web](http://localhost:3000). Kiểm tra ở terminal thứ hai.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/health
(Invoke-RestMethod http://127.0.0.1:3001/v1/status).storage.status
```

`/health` trả `ok` khi API phản hồi. Trạng thái `not_configured` cho biết chưa cấu hình PostgreSQL. Khi đó vẫn có thể đọc thị trường và dùng các luồng ví độc lập nếu RPC hoạt động. Để chạy riêng từng tiến trình, dùng `pnpm dev:api` và `pnpm dev:web`.

## Bật lưu trữ

1. Tạo cơ sở dữ liệu PostgreSQL **riêng cho phát triển** với quyền tạo bảng và chỉ mục. CI kiểm tra trên PostgreSQL 18.
2. Khi chưa có tệp cục bộ, sao chép [mẫu API](../../apps/api/.env.example) thành `apps/api/.env` và [mẫu web](../../apps/web/.env.example) thành `apps/web/.env.local`. Giữ các thiết lập cá nhân đã có. Chỉ đặt `DATABASE_URL` ở API. Kiểm tra biến môi trường của terminal vì nó có thể ưu tiên hơn tệp cấu hình.
3. Dừng API dev của phiên vừa chạy trước khi đổi cấu hình. Chạy `pnpm --filter @whaledex/api db:migrate`, rồi `pnpm dev`. [Lệnh migration](../../apps/api/src/migrate.ts) yêu cầu URL hợp lệ. [Runtime](../../apps/api/src/storage-runtime.ts) cũng chạy migration khi kết nối lại.
4. Chờ `ready` ở đường dẫn trạng thái. Kiểm tra lịch sử bằng phiên ví đã xác minh cho đúng địa chỉ. Trạng thái cơ sở dữ liệu và quyền phiên là hai điều kiện riêng.

| Nơi cấu hình     | Giá trị cần khớp                                                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API và web       | `APP_ORIGIN` trùng origin trình duyệt, mặc định `http://localhost:3000`. `localhost` và `127.0.0.1` là hai host khác nhau                                   |
| Web phía máy chủ | `API_ORIGIN` trỏ tới Fastify, mặc định `http://127.0.0.1:3001`. Chỉ bật `MARKET_READ_TRUST_FORWARDED_IP` sau proxy ghi đè header IP                         |
| Mạng             | `DEFAULT_SUI_NETWORK` và `NEXT_PUBLIC_DEFAULT_SUI_NETWORK` cùng là `testnet`. Dùng URL RPC công khai cho trình duyệt. Biến `NEXT_PUBLIC_*` đi vào bản build |
| Quản trị         | `ADMIN_WALLET_ADDRESSES` ở API là danh sách địa chỉ công khai đầy đủ, ngăn bằng dấu phẩy. Để trống khi không dùng                                           |

Khởi động lại dịch vụ sau khi đổi biến. Build lại web khi đổi biến công khai trong bản phát hành. Không đưa tệp môi trường thật vào Git.

## Quản trị và bản build

Khi PostgreSQL sẵn sàng, mở `/admin` bằng ví trong danh sách cho phép. Phiên ký quản trị riêng có thời hạn 15 phút. Thử tạo nháp trong môi trường cục bộ, chỉ bản đã công bố mới xuất hiện ở `/announcements`. Xem [logic quản trị](../../apps/api/src/admin.ts).

Dừng dev trước khi dùng các cổng mặc định cho bản build. Chạy `pnpm build`, sau đó mở hai terminal chạy `pnpm start:api` và `pnpm start:web`. Nếu gặp lỗi, tra [hướng dẫn xử lý](troubleshooting.md).
