# Cảnh báo giá

## Thiết lập

1. Chọn **Cảnh báo** để mở `/alerts`.
2. Tạo ngưỡng cho cặp SUI/DBUSDC và lưu. Danh sách được lưu trên máy chủ theo phiên ứng dụng ẩn danh, không gắn với ví.
3. Khi có thông báo, kiểm tra giá và hoạt động mới trên Trade trước khi quyết định giao dịch.

Cảnh báo được tính từ dữ liệu giao dịch SUI/DBUSDC đã khớp. Danh sách cảnh báo dùng phiên ứng dụng. Bộ đọc giao dịch khớp là dịch vụ riêng. Cảnh báo chỉ thông báo, không tự đặt lệnh và không ký thay người dùng.

| Trạng thái nguồn                                    | Cách hiểu                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------------- |
| Có giao dịch khớp mới                               | Có thể chạm ngưỡng. Giá này không bảo đảm lệnh tiếp theo sẽ khớp ở mức đó. |
| Máy chủ hoặc cơ sở dữ liệu chậm/lỗi                 | Danh sách có thể không tải được và thông báo có thể đến trễ.               |
| Nguồn giao dịch chậm, thiếu đoạn hoặc chưa xác định | Trang báo tình trạng dữ liệu. Đừng coi đó là giá hiện tại.                 |
| Không có dữ liệu mới                                | Không suy đoán giá hoặc khối lượng thay thế.                               |

Chỉ cặp SUI/DBUSDC được hỗ trợ. Chưa có cam kết hay số đo về thời gian gửi thông báo. Test UI/API không chứng minh thông báo được gửi tức thời.

**Bằng chứng:** [Trang](../../apps/web/src/app/alerts/page.tsx), [component và monitor](../../apps/web/src/components/price-alerts.tsx), [UI tests](../../apps/web/src/components/price-alerts.test.tsx), [API dùng phiên ứng dụng](../../apps/api/src/alerts.ts), [worker đọc giao dịch](../../apps/api/src/alert-worker.ts), [API tests](../../apps/api/src/alerts.test.ts).
