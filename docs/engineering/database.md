# Database và persistence

## Công nghệ và schema

API dùng PostgreSQL qua `pg` trong `apps/api/src/db.ts`; repository hiện không dùng Prisma schema. Schema được tạo bởi migration SQL trong mảng `migrations` của chính `db.ts`, được ghi dấu tại bảng `service_migrations`. Migration chạy trong transaction có advisory lock. Lệnh thủ công: `pnpm --filter @whaledex/api db:migrate`; runtime cũng tự migrate sau khi kết nối thành công.

Hiện có `service_documents(namespace, id, state jsonb, version, updated_at)` với khóa chính `(namespace,id)` và index expiry có điều kiện cho `state->>'expiresAt'`. Đây là document store tổng quát cho các session và application data; không có bảng orders/fills/balances làm nguồn sự thật. `update`/`updateMany` dùng transaction, advisory lock theo namespace/id và row lock; expiry cleanup theo batch, `SKIP LOCKED`.

## Vòng đời và degraded mode

`DATABASE_URL` tùy chọn. Runtime khởi động API trước khi storage sẵn sàng; status lần lượt `not_configured`, `connecting`, `ready`, `unavailable` hoặc `migration_failed`. Khi DB lỗi, store operations trả service unavailable và có retry; Fastify, chain reads và các chức năng Sui không phụ thuộc DB vẫn chạy. `/ready/application` cố ý báo 503 khi database không sẵn sàng dù `/ready` có thể báo Sui OK.

Data trong DB là session, alert, referral/points và sandbox demo persistence. Nó không chứng minh giao dịch on-chain và không được dùng thay DeepBook/Sui cho số dư, orders hay settlement.

## Vận hành

Giữ migration có ID bất biến và thêm migration mới thay vì sửa lịch sử đã áp dụng. Kiểm tra backup/retention theo môi trường triển khai. Không đưa `.env`, connection URL hoặc dữ liệu người dùng thật vào tài liệu/log/test fixture.
