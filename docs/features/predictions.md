# Dự đoán

## Đường dẫn

1. Chọn **Dự đoán** trên thanh điều hướng để mở `/outcomes`.
2. Mở một thị trường để xem chi tiết tại `/outcomes/market/{marketId}`.
3. Dùng `/outcomes/watchlist` để xem danh sách theo dõi và `/outcomes/portfolio` để xem danh mục.

Trang đọc các thị trường BTC/ETH của DeepBook Predict Testnet. Đây là sản phẩm riêng, nằm ngoài MVP DEX giao dịch giao ngay SUI/DBUSDC. Không nhầm nó với **Trade**.

| Trạng thái              | Cách hiểu                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Có thị trường           | Nội dung đọc từ DeepBook Predict Testnet.                                                      |
| Đang tải, rỗng hoặc lỗi | Chưa có dữ liệu dùng được. Không tự điền tỷ lệ hay kết quả.                                    |
| Có thao tác ký          | Xem kỹ thông tin trong ví. Chỉ trạng thái mạng lưới xác nhận mới chứng minh thao tác hoàn tất. |

Test giao diện không chứng minh có thanh khoản hay quyết toán thật. Chưa có mã giao dịch dự đoán được ghi nhận để nghiệm thu. Tính năng này không thuộc tiêu chí phát hành MVP.

**Bằng chứng:** [Route dispatch](../../apps/web/src/app/[section]/page.tsx), [Predict Testnet](../../apps/web/src/components/predict-live.tsx), [chi tiết thị trường](../../apps/web/src/app/outcomes/market/[marketId]/page.tsx), [tests](../../apps/web/src/components/predict-live.test.tsx), [phạm vi sản phẩm](../prd-whaledex.md).
