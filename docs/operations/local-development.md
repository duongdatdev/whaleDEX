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

## Staging Sui Testnet

[Web staging](https://whaledex-staging.duongdat030.workers.dev) đi qua Worker và Cloudflare Tunnel tới Next.js trên loopback cổng 3000. API cổng 3001 và PostgreSQL chỉ phục vụ nội bộ. Các [unit systemd và Worker](../../deploy/staging/) dùng tài khoản Linux `whaledex`, Node 24 trong `/opt/whaledex-node`, pnpm 11.19.0 và PostgreSQL qua Unix socket. Tệp `/etc/whaledex/tunnel.token` chỉ cho root đọc. Không đặt token này trong repository hoặc biến công khai của Next.js.

1. Người trực triển khai giải nén `git archive` của SHA đã kiểm tra vào thư mục mới `/srv/whaledex/releases/<sha>`. Dùng tài khoản dịch vụ, cài bằng `pnpm install --frozen-lockfile`, build shared, chạy format, lint, typecheck, test và build. Đặt cả hai biến mạng thành `testnet` và `NEXT_PUBLIC_API_URL` thành URL staging khi build. Chạy test PostgreSQL trên database riêng `whaledex_test`.
2. Rà tính tương thích của migration với bản trước. Chạy `node apps/api/dist/migrate.js` bằng tài khoản dịch vụ với DATABASE_URL trong unit API. Ghi lại đích hiện tại bằng `readlink -f /srv/whaledex/current`. Chuyển symlink `current` tới bản mới, rồi chạy `sudo systemctl restart whaledex-api whaledex-web`. Khi đổi unit, cài bản mới vào `/etc/systemd/system` và chạy `sudo systemctl daemon-reload` trước khi restart.
3. Khi đổi Worker, chạy `node --test deploy/staging/worker.test.mjs`, rồi `wrangler deploy -c deploy/staging/wrangler.jsonc`. Kiểm tra `/health`, `/ready/application` trên API nội bộ, `/trade`, `/swap` và `/api/application/status` trên web công khai. Xem `journalctl -u whaledex-probe -u whaledex-api` để theo dõi kiểm tra mỗi phút.
4. Nếu cần quay lại, trỏ `current` về đích đã ghi, restart hai dịch vụ và kiểm tra lại. Nếu Worker cũng thay đổi, dùng `wrangler rollback <version-id> -c deploy/staging/wrangler.jsonc` với phiên bản đã xác minh. Không tự động hạ schema hoặc xóa dữ liệu.

Để đổi provider API, cập nhật `SUI_GRPC_URL` trong `/etc/whaledex/api.env` bằng quyền root, restart API rồi xác minh `sui.network` là `testnet` và checkpoint tăng. Giữ cấu hình cũ để khôi phục nếu lỗi. Đổi RPC công khai phía web cần build lại. Không dùng URL chứa khóa ở trình duyệt.
