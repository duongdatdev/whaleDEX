# Lưu trữ PostgreSQL

PostgreSQL lưu trạng thái dịch vụ như phiên, cảnh báo, giới thiệu và dữ liệu mô phỏng. Để đối chiếu lệnh và tài sản, đọc Sui và DeepBook theo [luồng dữ liệu](../architecture/data-flow.md). Một bản ghi trong cơ sở dữ liệu không chứng minh giao dịch đã khớp.

## Schema và phiên bản

[db.ts](../../apps/api/src/db.ts) chứa SQL và lớp truy cập qua `pg`. Hàm `migrate` lấy khóa tư vấn trong giao dịch PostgreSQL để tránh hai tiến trình cùng áp dụng một phiên bản. Bảng `service_migrations` lưu `id` và `applied_at`. Bổ sung thay đổi bằng ID mới để các cơ sở dữ liệu đã nâng cấp và cài mới có thể đối chiếu cùng lịch sử.

| Migration                           | Cấu trúc                                                                                                                       | Điều cần kiểm tra                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `001_service_documents`             | Khóa chính `(namespace, id)`, hai cột kiểu text. `state` là JSONB, `version` là bigint mặc định 1, `updated_at` là timestamptz | Cùng ID có thể xuất hiện ở hai nhóm dữ liệu. Đọc đúng namespace |
| `002_service_document_expiry_index` | Chỉ mục `service_documents_expiry` theo namespace và giá trị số của `state.expiresAt`                                          | Chỉ áp dụng cho chuỗi gồm toàn chữ số                           |

## Ghi đồng thời và dọn dữ liệu

- `update` và `updateMany` lấy khóa theo namespace và ID trong giao dịch. Khi cập nhật bản ghi có sẵn, phiên bản tăng và thời gian được ghi lại. Kiểm tra các thao tác nhiều khóa khi thay đổi cơ chế đăng ký cảnh báo.
- `pruneExpiredDocuments` hỗ trợ xem trước bằng `dryRun` và xử lý theo lô. Truy vấn bỏ qua dòng đang khóa bằng `SKIP LOCKED`. Danh sách hết hạn gồm phiên demo, phiên ví, phiên quản trị và yêu cầu ký đăng nhập cho hai loại ví. Không suy diễn rằng mọi bản ghi có `expiresAt` đều bị dọn.
- [Runtime lưu trữ](../../apps/api/src/storage-runtime.ts) kiểm tra kết nối và áp dụng migration khi phục hồi. Phân biệt `not_configured`, `connecting`, `unavailable`, `migration_failed` và `ready` theo [hướng dẫn xử lý](../operations/troubleshooting.md).

## Kiểm tra thay đổi

Đặt `DATABASE_URL` ở API cho [lệnh migration](../../apps/api/src/migrate.ts). Chạy `pnpm --filter @whaledex/api db:migrate` trên cơ sở dữ liệu phát triển. Với [bộ kiểm thử PostgreSQL](../../apps/api/src/db.postgres.integration.test.ts), đặt riêng `TEST_DATABASE_URL` rồi chạy `pnpm --filter @whaledex/api test:postgres`. Bộ kiểm thử tạo và xóa schema riêng, kiểm tra migration đồng thời, tính nguyên tử và dọn dữ liệu.
