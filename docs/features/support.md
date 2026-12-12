# Hướng dẫn bắt đầu

## Kết nối và giao dịch

1. Mở **Hướng dẫn** trong menu **Thêm** (`/help`) và kết nối ví Sui Testnet.
2. Nhận SUI từ Sui Faucet để trả phí mạng. Muốn đặt Market/Limit, cần DBUSDC và DEEP rồi nạp token vào BalanceManager.
3. Mở **Swap** để đổi trực tiếp từ ví hoặc **Trade** để đặt Market/Limit.
4. Sau khi ký, xem mã giao dịch và trạng thái trên Trade. Nếu chưa rõ kết quả, kiểm tra mã trước khi thử lại.

Trang Help có liên kết Sui Faucet, form yêu cầu DBUSDC/DEEP và tài liệu funding DeepBook. Không nhập seed phrase/private key vào các biểu mẫu. Việc cấp token có thể mất thời gian.

| Cần giúp với              | Mở                                                 |
| ------------------------- | -------------------------------------------------- |
| Swap trực tiếp từ ví      | `/swap`                                            |
| Đặt lệnh hoặc xem lệnh mở | `/trade#account-heading` hoặc `/trade#open-orders` |
| Nạp/rút BalanceManager    | `/assets#account-heading`                          |
| Kiểm tra giao dịch cũ     | `/trade` và mở digest trong Explorer               |

Token Testnet không có giá trị thật. `/orders` là đường dẫn cũ chuyển về Trade. Nếu giao dịch chưa rõ trạng thái, đừng gửi lặp trước khi tra digest.

**Bằng chứng:** [Help page](../../apps/web/src/app/help/page.tsx), [navigation](../../apps/web/src/components/site-layout.tsx), [wallet guidance tests](../../apps/web/src/components/wallet-panel.test.tsx), [funding và kiểm chứng Testnet](../testing/testnet-verification.md), [phạm vi MVP](../prd-whaledex.md).
