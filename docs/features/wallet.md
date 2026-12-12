# Ví và số dư

**Mục đích.** Kết nối ví Sui để đọc tài sản Testnet và tự ký các giao dịch; WhaleDEX không nhận seed phrase/private key và không lưu ký tài sản. Network giao dịch hiện được khóa ở Sui Testnet.

**Đường đi.** Nút ví ở header → kết nối ví tương thích → chọn account Testnet. `/assets` hiển thị số dư ví SUI, DBUSDC, DEEP và liên kết tới `/trade` hoặc phần BalanceManager. Số dư ví không bao gồm coin đã nạp vào BalanceManager. Market/Limit cần số dư trong manager; Swap dùng coin trực tiếp trong ví.

**Trạng thái và cảnh báo.** Đang tải, chưa kết nối, sai mạng, lỗi đọc và số dư cũ được trình bày riêng. Đổi ví/mạng làm vô hiệu dữ liệu account cũ; không coi lỗi refresh là số dư zero. Không có private key gửi lên API. Token Testnet không có giá trị tiền thật.

**Bằng chứng.** [Wallet UI](../../apps/web/src/components/wallet-panel.tsx), [số dư](../../apps/web/src/components/wallet-balances.tsx), [test wallet](../../apps/web/src/components/wallet-panel.test.tsx), [test số dư](../../apps/web/src/components/wallet-balances.test.tsx), [hướng dẫn Testnet](../testing/testnet-verification.md).
