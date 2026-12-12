# Kỹ thuật backend

`apps/api` là Fastify 5, TypeScript strict, ESM. `src/server.ts` parse env qua Zod, tạo `createStorageRuntime`, dựng `buildApp`, bật storage probe và bắt đầu lắng nghe. Mặc định `HOST=127.0.0.1`, `PORT=3001`. SIGINT/SIGTERM đóng app và pool. `buildApp` cũng được dùng bằng Fastify inject trong tests.

Backend không thực thi giao dịch DEX của user. Nó cung cấp health/readiness, Sui network/market/account reads, explorer, transaction status, indexed history và các application/demo services. Market routes gọi Sui gRPC/DeepBook reader hoặc DeepBook Testnet indexer; account routes xác minh owner/BalanceManager và đọc chain/history. Ví vẫn là bên ký và submit.

## Storage runtime và lỗi

`DATABASE_URL` không bắt buộc để server chạy. Khi có URL, pool PostgreSQL dùng giới hạn kết nối, timeout truy vấn và migrations SQL. Runtime thử kết nối, migrate khi cần, poll định kỳ; lỗi kết nối chuyển `unavailable`, lỗi migration chuyển `migration_failed`, retry có backoff. Khi chưa cấu hình status là `not_configured`. `GET /ready` báo readiness Sui và storage riêng; `GET /ready/application` cần cả hai sẵn sàng; `/v1/status` trả trạng thái storage.

Storage failure không tắt Fastify và không chặn các route độc lập với document store. Các route cần session/persistence không đăng ký nếu không có store hoặc trả service error/503. Error handler map `DATABASE_UNAVAILABLE` thành HTTP 503 với mã database tổng quát; tránh lộ connection string hoặc nội dung nhạy cảm.

## Quyền và bảo mật

Wallet session xác thực bằng challenge ký message Sui, nonce có hạn và cookie; các route wallet-bound kiểm tra address trên session khớp query. Admin sử dụng allowlist wallet từ `ADMIN_WALLET_ADDRESSES` và session quản trị riêng. CORS/origin và auth limits được áp dụng ở luồng tương ứng; Next application proxy chỉ cho phép danh sách endpoint, giới hạn body admin, truyền cookie và từ chối method ngoài GET/POST/DELETE. Đây không phải auth cho spot trading: spot transaction được wallet ký.

## Logs và worker

Fastify logger tránh ghi nội dung giao dịch/secret. Alert polling và cleanup document chạy theo lịch khi storage sẵn sàng; lỗi worker được log bằng mã. Chúng không phải matching engine hay transaction relayer.
