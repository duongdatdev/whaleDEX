# Ví và số dư

## Bắt đầu

1. Chọn nút kết nối ví ở đầu trang và chọn ví Sui tương thích.
2. Chuyển ví sang **Sui Testnet**. WhaleDEX chỉ cho phép giao dịch trên mạng này.
3. Mở **Tài sản** (`/assets`) để xem SUI, DBUSDC, DEEP, DBUSDT, WAL và DBTC. SUI cần cho phí mạng. DEEP dùng trả phí giao dịch.
4. Chọn **Swap** để đổi token trực tiếp từ ví. Muốn đặt Market hoặc Limit, cần nạp token vào BalanceManager trên `/trade`.

WhaleDEX không hỏi seed phrase/private key và không ký thay người dùng. Token Testnet chỉ dùng thử nghiệm, không có giá trị tiền thật.

| Trạng thái                 | Cách hiểu                                                      |
| -------------------------- | -------------------------------------------------------------- |
| Đang tải                   | Chờ dữ liệu on-chain.                                          |
| Chưa kết nối hoặc sai mạng | Kết nối ví hoặc chuyển sang Sui Testnet.                       |
| Lỗi làm mới                | Số liệu cũ có thể còn hiển thị. Không xem lỗi là số dư bằng 0. |
| Đổi account                | Số dư cũ được bỏ và đọc lại cho ví mới.                        |

Số dư trong ví không gồm tài sản đã nạp vào BalanceManager. Dữ liệu ví/manager được đọc riêng.

**Bằng chứng:** [Wallet UI](../../apps/web/src/components/wallet-panel.tsx), [số dư](../../apps/web/src/components/wallet-balances.tsx), [tests](../../apps/web/src/components/wallet-panel.test.tsx), [kiểm chứng Testnet](../testing/testnet-verification.md).
