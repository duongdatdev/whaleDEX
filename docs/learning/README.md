# Chương 3 · Phân tích yêu cầu từ một sản phẩm đang chạy

Bắt đầu từ câu hỏi “Tôi vừa ký giao dịch, vì sao số dư chưa thay đổi?”. Một câu trả lời đúng cần phân biệt thao tác ký, gửi yêu cầu, kết quả thực thi và việc lệnh đã khớp hay chưa. [Bài thực hành](practical-lab.md) hướng dẫn kiểm tra từng bước bằng dữ liệu giả lập.

## Chọn nguồn theo câu hỏi

| Muốn biết                 | Nguồn cần đọc                                                                                                                                                                                                                               | Giới hạn                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Đâu là yêu cầu đã chốt?   | [PRD](../product/prd.md), [phạm vi MVP](../product/mvp-scope.md), [ADR-0003](../architecture/adr/0003-sui-deepbook-mvp.md)                                                                                                                  | Mô tả mục tiêu và quyết định kiến trúc                                      |
| Hệ thống đang làm gì?     | [Kết nối ví](../../apps/web/src/lib/dapp-kit.ts), [thị trường DeepBook](../../apps/web/src/lib/deepbook.ts), [lệnh](../../apps/web/src/lib/deepbook-orders.ts), [xử lý giao dịch](../../apps/web/src/components/use-trading-transaction.ts) | Đã có mã tích hợp. Đọc nơi gọi và trạng thái lỗi trước khi kết luận         |
| Đã kiểm tra điều gì?      | [Ma trận truy xuất](../testing/traceability.md) và [hồ sơ Testnet](../testing/testnet-verification.md)                                                                                                                                      | Kịch bản dùng ví giả lập không xác nhận đã ký trên mạng                     |
| Yêu cầu thay đổi thế nào? | [Bài tập PRD cũ](../archive/chapter-3-mvp-prd.md) và [lộ trình](../product/roadmap.md)                                                                                                                                                      | Các nhận định về trạng thái trong bản lưu chỉ áp dụng ở thời điểm biên soạn |

## Dùng AI để rà soát yêu cầu

1. Chọn một hành vi cụ thể, chẳng hạn báo giá hết hạn khi người dùng sắp ký. Ghi lại mã yêu cầu và kết quả mong đợi.
2. Đọc đoạn mã quyết định hành vi, bài kiểm thử và dữ liệu đầu vào của bài đó. Ghi riêng điều quan sát được, suy luận và điều chưa biết.
3. Nhờ AI tìm phản ví dụ. Có thể dùng câu lệnh mẫu dưới đây, sau đó tự mở từng đường dẫn AI nêu.
4. Viết lại yêu cầu bằng điều kiện, hành động và kết quả đo được. Gắn bằng chứng vào đúng mã trong ma trận. Tách phần đề xuất bổ sung khỏi hành vi đã kiểm chứng.

> Chỉ dựa vào các đoạn mã và test đã cung cấp, hãy xác định điều gì xảy ra khi ví đổi tài khoản sau lúc xem giá. Dẫn tên hàm, tên test và chỉ ra bước nào cần kiểm chứng bằng ví thật. Nếu bằng chứng mâu thuẫn, nêu cả hai nguồn.

Giữ nhật ký gồm nguồn, câu lệnh, đầu ra, phần đã sửa, người rà soát và thời điểm. Dùng dữ liệu mẫu đã loại bỏ khóa, cookie, thông tin cá nhân và URL chứa thông tin xác thực. Không đưa dữ liệu phỏng vấn giả định vào báo cáo nghiên cứu người dùng.
