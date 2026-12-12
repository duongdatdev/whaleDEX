# Danh mục tài sản

**Đường đi.** Header Tài sản → `/assets`. Khu vực số dư đọc SUI, DBUSDC, DEEP trong ví; liên kết Hoạt động và Nạp/Rút đưa tới phần tương ứng trên Trade. Portfolio có thể hiện ước tính giá trị/PnL từ dữ liệu Testnet, kèm nguồn và độ phủ dữ liệu; phần này không phải số dư có thể rút.

Wallet balance, manager available, locked và settled là các đại lượng khác nhau. Dữ liệu manager chỉ có sau khi kết nối account Testnet và xác minh manager; coin đang khóa không phải available. Portfolio/history/API là derived read model; chain vẫn là nguồn sự thật. Khi database/read model degraded, banner cảnh báo và phần lịch sử/analytics có thể không tải; không suy ra giao dịch hoặc số dư bằng 0.

Giá mark có thể thiếu/stale, history có thể không đầy đủ và PnL chỉ là ước tính theo dữ liệu có sẵn. Các trạng thái thiếu giá được ghi rõ thay vì dựng kết quả. Chưa có tuyên bố về độ đầy đủ của lịch sử hay nghiệm thu bằng giao dịch ví thật.

**Bằng chứng.** [Assets route](../../apps/web/src/app/assets/page.tsx), [wallet balances](../../apps/web/src/components/wallet-balances.tsx), [connected portfolio](../../apps/web/src/components/connected-portfolio.tsx), [portfolio tests](../../apps/web/src/components/connected-portfolio.test.tsx), [DB status banner](../../apps/web/src/components/database-status-banner.tsx).
