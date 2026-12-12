# Dự đoán

**Đường đi.** Chọn Dự đoán trên menu → `/outcomes`; market detail ở `/outcomes/market/{marketId}`, danh sách theo dõi tại `/outcomes/watchlist`, danh mục tại `/outcomes/portfolio`. Trang hiện đọc thị trường BTC/ETH của DeepBook Predict Testnet; đây là tích hợp riêng, ngoài MVP spot DEX DeepBookV3.

Không nhầm trang này với giao dịch Spot SUI/DBUSDC. Thực hiện/claim outcome nếu được bật sẽ là luồng tài sản độc lập cần xem kỹ review, chữ ký và trạng thái chain; test fixture không phải bằng chứng giao dịch thật. Các market/odds/kết quả chỉ hiện khi nguồn trả dữ liệu; lỗi, empty và stale không được thay bằng kết quả giả.

Trang/app và test xác nhận hành vi code, không chứng minh thanh khoản hoặc settlement live. Không có báo cáo giao dịch dự đoán ký thật trong hồ sơ này; tính năng không thuộc acceptance MVP và không được mô tả như đã nghiệm thu.

**Bằng chứng.** [Route dispatch](../../apps/web/src/app/[section]/page.tsx), [live component](../../apps/web/src/components/predict-live.tsx), [outcomes route](../../apps/web/src/app/outcomes/market/[marketId]/page.tsx), [live tests](../../apps/web/src/components/predict-live.test.tsx), [product scope](../prd-whaledex.md).
