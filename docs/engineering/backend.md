# API Fastify và dịch vụ nền

[server.ts](../../apps/api/src/server.ts) nạp cấu hình, tạo bộ quản lý kết nối PostgreSQL rồi truyền các hàm đọc vào [buildApp](../../apps/api/src/app.ts). Fastify có thể lắng nghe trước khi lưu trữ sẵn sàng. Mặc định API ở `127.0.0.1:3001`. Khi nhận SIGINT hoặc SIGTERM, tiến trình đóng ứng dụng và kết nối cơ sở dữ liệu.

## Phân biệt các phép kiểm tra

| GET                  | Câu hỏi                                  | Diễn giải                                                          |
| -------------------- | ---------------------------------------- | ------------------------------------------------------------------ |
| `/health`            | API trả lời được không?                  | `ok` chỉ xác nhận tiến trình phản hồi                              |
| `/v1/status`         | Kho dữ liệu đang ở trạng thái nào?       | Đọc `storage.status` không cần kiểm tra RPC                        |
| `/ready`             | Có thể đọc mạng Sui đã cấu hình không?   | Mã HTTP phụ thuộc Sui. Xem trạng thái lưu trữ riêng trong phản hồi |
| `/ready/application` | Cả Sui và dữ liệu ứng dụng đều sẵn sàng? | 200 khi Sui là `ok` và lưu trữ là `ready`, còn lại là 503          |

Khi DB lỗi, các lượt đọc Sui độc lập vẫn có thể tiếp tục. Lỗi thao tác kho dữ liệu được chuyển thành phản hồi 503. Xem [xử lý sự cố](../operations/troubleshooting.md) trước khi kết luận dịch vụ giao dịch ngừng hoạt động.

## Phiên và quyền truy cập

| Phiên                  | Mục đích                                                                          | Nguồn đối chiếu                                                                   |
| ---------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Phiên trình duyệt demo | Lưu ngưỡng cảnh báo và trạng thái mô phỏng. Thao tác ghi cảnh báo kiểm tra origin | [Phiên](../../apps/api/src/sessions.ts), [cảnh báo](../../apps/api/src/alerts.ts) |
| Phiên ví               | Ký thông điệp để xác minh địa chỉ. Phiên thông thường có thời hạn một giờ         | [Xác minh ví](../../apps/api/src/wallet-session.ts)                               |
| Quản trị               | Danh sách ví được phép và phiên riêng 15 phút. Chỉ đăng ký khi đủ điều kiện       | [Quản trị](../../apps/api/src/admin.ts)                                           |

Chữ ký đăng nhập không trao quyền đặt lệnh. Ví người dùng ký từng giao dịch tài sản. Xem [bảng API](api.md) để đối chiếu đường dẫn Fastify với các tuyến trung gian Next.js.

## Tác vụ nền

[Dịch vụ ứng dụng](../../apps/api/src/application-services.ts) lên lịch [đánh giá cảnh báo](../../apps/api/src/alert-worker.ts) nếu có kho và nguồn giao dịch. Mặc định khoảng chờ giữa các lần là 15 giây. Khi kho chưa sẵn sàng, tác vụ hoãn lần đọc. Đây không phải cam kết độ trễ gửi thông báo. Tác vụ dọn dữ liệu xem trước bản ghi hết hạn và xử lý theo lô. Cả hai đăng ký dừng khi ứng dụng đóng.

Dùng Fastify `inject` theo [kiểm thử API](../../apps/api/src/app.test.ts) để kiểm tra phản hồi mà không mở cổng. Kiểm tra [hành vi worker](../../apps/api/src/alert-worker.test.ts) riêng với dữ liệu mẫu.
