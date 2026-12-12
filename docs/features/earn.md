# Earn

**Đường đi.** Menu Earn → `/earn`. Component live kết nối DeepBook Margin Testnet để cung cấp thanh khoản, đọc/quản lý ký quỹ và vay DBUSDC. Đây là tích hợp on-chain riêng, không phải chức năng MVP spot DEX và không phải staking.

Các thao tác làm thay đổi tài sản phải được xem review và ký bằng ví; kiểm tra vị thế, amount, network, phí và trạng thái trước khi tiếp tục. Loading/error/empty không phải số dư hay lợi suất bằng không. Không suy diễn APY, thu nhập hoặc khoản vay khi dữ liệu tương ứng không có.

`EarnDemo` và các account demo là dữ liệu/phiên giả lập tách biệt, không gửi lên chain; banner DEMO nêu rõ điều này. Việc component live gọi Testnet không chứng minh giao dịch thật đã được ký hay vị thế đã xác nhận; chưa có bằng chứng acceptance transaction trong docs. Sản phẩm ngoài phạm vi MVP.

**Bằng chứng.** [Route](../../apps/web/src/app/[section]/page.tsx), [live Earn](../../apps/web/src/components/earn-live.tsx), [loader](../../apps/web/src/components/testnet-product-loaders.tsx), [demo](../../apps/web/src/components/earn-demo.tsx), [demo tests](../../apps/web/src/components/earn-demo.test.tsx).
