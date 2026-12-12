# Staking

**Đường đi.** Menu Staking → `/staking`. Component live đọc validator và delegated position từ Sui Testnet; nếu thao tác stake/unstake khả dụng, yêu cầu được gửi bằng chữ ký của ví. Đây là tính năng Sui độc lập, không thuộc MVP giao dịch spot DeepBook.

Kiểm tra validator, lượng SUI, phí và tác động/thời gian unlock được UI/wallet nêu trước khi ký. Đọc validator/position thành công chỉ là public read; không chứng minh stake/unstake. Chờ ký, submitted, confirmed, rejected, failed và unknown cần phân biệt. Khi RPC lỗi hoặc dữ liệu trống, không tự tạo vị thế/lợi nhuận.

`StakingDemo` là phiên mô phỏng riêng, không gửi giao dịch on-chain. Không dùng kết quả demo/test làm bằng chứng staking Testnet thật. Chưa có digest giao dịch staking được ghi nhận để nghiệm thu.

**Bằng chứng.** [Route dispatch](../../apps/web/src/app/[section]/page.tsx), [live panel](../../apps/web/src/components/staking-panel.tsx), [live tests](../../apps/web/src/components/staking-panel.test.tsx), [demo](../../apps/web/src/components/staking-demo.tsx), [demo tests](../../apps/web/src/components/staking-demo.test.tsx).
