# Xử lý sự cố

Kiểm tra [hai đường dẫn sức khỏe và lưu trữ](local-development.md) trước khi thay đổi cấu hình. So sánh thời điểm lỗi với lần cập nhật gần nhất trên giao diện.

| Dấu hiệu                             | Ảnh hưởng                                                                                        | Cách kiểm tra và xác nhận phục hồi                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Không gọi được `/health`             | Chức năng qua API có thể gián đoạn                                                               | Kiểm tra tiến trình, HOST, PORT và API_ORIGIN. Thử trực tiếp API rồi thử proxy web                                                                                                            |
| `not_configured`                     | Chức năng cần lưu trữ không khả dụng                                                             | Đặt DATABASE_URL ở API, chạy migration trên đúng DB rồi khởi động lại. Chờ `ready`                                                                                                            |
| `connecting` hoặc `unavailable`      | Truy vấn kho tài liệu có thể trả 503. Phiên, cảnh báo, lịch sử lưu trên máy chủ có thể gián đoạn | Kiểm tra địa chỉ, quyền và khả năng kết nối PostgreSQL. Runtime tự thử lại với khoảng chờ tăng từ 1 đến 30 giây. Khi `ready`, đọc lại dữ liệu phụ thuộc DB                                    |
| `migration_failed`                   | DB phản hồi nhưng cấu trúc chưa sẵn sàng                                                         | Đối chiếu quyền tạo bảng, chỉ mục và phiên bản `service_migrations` với [SQL](../../apps/api/src/db.ts). Sửa nguyên nhân và chạy lại lệnh migration. Không xóa dữ liệu để bỏ qua lỗi          |
| Từ chối truy cập khi DB đã sẵn sàng  | Phiên hoặc origin không hợp lệ                                                                   | Kiểm tra origin, ví hiện tại, thời hạn phiên và danh sách quản trị. Xác minh lại đúng loại phiên                                                                                              |
| Sổ lệnh trống, giá cũ hoặc thiếu giá | Giới hạn báo giá và định giá danh mục                                                            | Phân biệt lỗi RPC với thị trường không có thanh khoản. Kiểm tra tuổi dữ liệu, cặp và trạng thái từng nguồn. Chỉ cộng tài sản có giá. Khi không có giá cho số dư dương, hiển thị chưa định giá |
| Gửi giao dịch rồi mất kết nối        | Kết quả có thể chưa xác định                                                                     | Giữ digest, kiểm tra lại cùng mạng và ví, đối chiếu Explorer. Cảnh báo nguy cơ trùng trước khi cho người dùng tiếp tục. Không tự gửi lại                                                      |
| Cảnh báo không cập nhật              | Có thể thiếu dữ liệu giá trong khoảng gián đoạn                                                  | Kiểm tra [worker](../../apps/api/src/alert-worker.ts), trạng thái lưu trữ và lần đọc giá gần nhất. Xác nhận mốc kiểm tra tiến lên sau phục hồi                                                |
| Build dừng ở `next/font/google`      | Turbopack báo `next/font/google queries have exactly one entry` với JetBrains Mono               | Ghi phiên bản Next.js và so sánh với bản cài sạch từ cùng lockfile. Build thành công ở thư mục đã có cache chưa đủ để loại trừ lỗi. Chỉ kiểm tra mạng và chứng chỉ nếu log báo lỗi tải phông. |

## Theo dõi sự cố Testnet

Người trực API kiểm tra `/ready/application` mỗi phút. Nếu có hai lần 503 liên tiếp, so sánh với `/health` và `/ready`. Log `api_unavailable` chỉ ghi mẫu route, mã HTTP và thời gian xử lý. Xem `sui_readiness` để phân biệt lỗi RPC, sai mạng và kho dữ liệu. So sánh `latencyMs` với timeout của provider. Nếu sai mạng, ngừng cho phép ký cho đến khi xác minh lại Testnet.

Người trực dữ liệu lọc `market_source` theo cặp và nguồn. `stale` có thể do không có giao dịch. Đối chiếu sổ lệnh và thời điểm cập nhật trước khi kết luận indexer gián đoạn. `unavailable` cần kiểm tra nguồn tương ứng. API giới hạn cảnh báo cùng trạng thái trong 60 giây và ghi `live` khi phục hồi. Các sự kiện thị trường xuất hiện khi có lượt đọc.

Khi RPC hoặc indexer gián đoạn, giữ digest và kiểm tra Explorer trước khi thử lại. Không gửi lại giao dịch chưa rõ kết quả. Sau phục hồi, đọc lại lệnh còn mở trước khi hủy và đối chiếu số dư khả dụng trước khi rút. Nếu lỗi bắt đầu sau triển khai, quay lại bản ứng dụng đã kiểm chứng và kiểm tra lại cả hai endpoint readiness. Không đưa URL chứa khóa, chữ ký, seed hay nội dung yêu cầu vào báo cáo.

## Kiểm tra khi PostgreSQL gián đoạn

Trong môi trường thử nghiệm, chạy kịch bản mất lưu trữ của [Playwright](../../apps/web/e2e/app-flows.spec.ts). Kiểm tra thông báo, truy cập thị trường và khả năng dùng ví độc lập. Thử lại phiên và lịch sử sau phục hồi. Kịch bản dùng dữ liệu giả lập. Giao dịch phụ thuộc RPC và ví vẫn cần [kiểm chứng Testnet](../testing/testnet-verification.md).

Khi báo lỗi, ghi phiên bản, thời điểm, trạng thái và mã lỗi đã lọc. Không chia sẻ cookie, nội dung ký, URL có thông tin xác thực hoặc khóa ví.
