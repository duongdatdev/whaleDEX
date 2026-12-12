# Hướng dẫn và hỗ trợ

**Đường đi.** Menu Thêm → Hướng dẫn (`/help`). Trang giải thích bắt đầu: kết nối ví Sui Testnet, nhận token thử nghiệm, nạp vào BalanceManager cho Market/Limit, xem lệnh/digest; Swap dùng trực tiếp số dư ví. Liên kết tới Sui Faucet, form yêu cầu DBUSDC/DEEP của DeepBook và hướng dẫn funding. Không nhập seed phrase/private key vào form bên ngoài.

Các đường dẫn trợ giúp: `/trade`, `/swap`, `/assets#account-heading`, `/trade#open-orders`; `/orders` cũ chuyển về Trade. Nếu ví sai network, thiếu gas/token, market stale hoặc database/history lỗi, hướng dẫn kiểm tra nguồn/digest và thử lại sau khi xác minh trạng thái. Với giao dịch unknown, không submit lại trước khi tra digest.

Token Testnet không có giá trị thật; form token có thể không cấp ngay. Đây là hướng dẫn sản phẩm, không phải kênh hỗ trợ vận hành hay bảo đảm cấp token.

**Bằng chứng.** [Help page](../../apps/web/src/app/help/page.tsx), [navigation/routes](../../apps/web/src/components/site-layout.tsx), [Testnet verification & funding](../testing/testnet-verification.md), [product scope](../prd-whaledex.md).
