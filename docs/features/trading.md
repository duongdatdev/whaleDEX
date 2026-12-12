# Giao dịch Spot

**MVP.** `/trade` là bàn Spot DeepBookV3 Testnet cho người mới lẫn người quen sổ lệnh. Người mới có thể bắt đầu bằng Swap trực tiếp từ ví; Market/Limit cần BalanceManager. Người dùng nâng cao chọn market/side/order type, xem book và kiểm tra tick, lot, min size, phí, gas và giá trước khi ký. `/trade?mode=demo` là demo riêng, không gửi giao dịch.

**Luồng.** Kết nối ví Testnet → đọc market và manager đã xác minh → nạp coin nếu cần → nhập Market (giá bảo vệ/IOC), Limit hoặc Post-only → review intent → ký trong ví → lưu digest/theo dõi → chỉ đánh dấu confirmed khi chain xác nhận. Open orders, partial fills và cancel có trạng thái riêng; hủy cũng là giao dịch cần ký. Deposit/withdraw ở panel tài khoản.

**Ranh giới và trạng thái.** DeepBook/Sui là nguồn sự thật. UI test/mocks không chứng minh thành công Testnet. Reject, RPC failure, insufficient balance/gas, stale market/quote và kết quả unknown không được biểu diễn thành success; unknown cần kiểm digest trước khi tiếp tục. Chưa có giao dịch tài sản/order end-to-end được xác nhận bằng ví thật; release gate vẫn mở.

**Bằng chứng.** [Trade route](../../apps/web/src/app/trade/page.tsx), [trade desk](../../apps/web/src/components/trade-desk.tsx), [BalanceManager](../../apps/web/src/components/balance-manager-panel.tsx), [open orders](../../apps/web/src/components/open-orders-panel.tsx), [tests](../../apps/web/src/components/trade-desk.test.tsx), [roadmap](../DOCS.md).
