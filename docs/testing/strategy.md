# Kiểm thử và giới hạn bằng chứng

Chạy tại thư mục gốc theo [hướng dẫn cài đặt](../operations/local-development.md). Build `@whaledex/shared` trước khi chạy riêng API hoặc web trên checkout mới.

| Mục đích                                                       | Lệnh                                                                                                          | Kết quả cần kiểm tra                                                                                                                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kiểm tra nhanh theo phạm vi                                    | `pnpm --filter @whaledex/shared test`, `pnpm --filter @whaledex/api test`, `pnpm --filter @whaledex/web test` | Kiểm tra schema, xử lý route, thành phần UI và script provider. Đọc cả số test bị bỏ qua                                                                                                    |
| [CI chung](../../.github/workflows/ci.yml)                     | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`                                 | Tất cả trả mã 0. Build web cần tải được phông chữ hoặc có bộ nhớ đệm phù hợp                                                                                                                |
| [PostgreSQL](../../.github/workflows/postgres-integration.yml) | `pnpm --filter @whaledex/api test:postgres`                                                                   | Đặt TEST_DATABASE_URL trỏ DB thử nghiệm riêng có quyền tạo và xóa schema. Xác nhận suite thực sự chạy. Thiếu biến thì [suite](../../apps/api/src/db.postgres.integration.test.ts) bị bỏ qua |
| [Trình duyệt](../../.github/workflows/web-e2e.yml)             | `pnpm --filter @whaledex/web exec playwright install chromium` rồi `pnpm --filter @whaledex/web test:e2e`     | Cổng 3173 trống. [Cấu hình](../../apps/web/playwright.config.ts) dùng Chromium desktop và Pixel 7 giả lập. Kiểm tra mất DB, cảnh báo, khôi phục digest và định giá một phần                 |
| [Testnet chỉ đọc](testnet-verification.md)                     | `pnpm --filter @whaledex/web verify:testnet`                                                                  | Cần API và mạng. Đọc trạng thái từng nguồn và từng chiều báo giá. Đây là kiểm tra riêng ngoài CI xác định                                                                                   |

## Từ kiểm thử đến kết luận

1. Xác định mã yêu cầu và kết quả mong đợi trong [PRD](../product/prd.md). Kiểm tra cả trường hợp lỗi, đổi ví, mất mạng và tải lại trang khi phù hợp.
2. Ghi commit, lệnh, môi trường và kết quả thực hiện. Fixture, ví giả lập và PostgreSQL cục bộ chứng minh những hành vi khác nhau. Ghi riêng bước chưa chạy.
3. Với giao dịch, bổ sung bằng chứng ký và kết quả thực thi theo [quy trình Testnet](testnet-verification.md). Một lệnh đã được đặt có thể vẫn chưa khớp. Chưa có bằng chứng thì để trạng thái chờ xác minh.
4. Khi chỉ sửa tài liệu, đối chiếu liên kết nội bộ, tên tệp, mã yêu cầu, lệnh thực tế, phạm vi bản lưu và trạng thái hiện hành. Chạy `git diff --check` và kiểm tra định dạng trước khi commit.
