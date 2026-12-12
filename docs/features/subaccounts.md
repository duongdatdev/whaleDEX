# Tài khoản phụ / BalanceManager

**Đường đi.** Menu Thêm → Tài khoản phụ (`/subAccounts`) quản lý các BalanceManager; trên `/assets`/`/trade`, panel tài khoản giao dịch hiển thị manager phục vụ lệnh. BalanceManager là shared object trên Sui do owner kiểm soát qua chữ ký, không phải ví custody của WhaleDEX. Manager phải được xác minh đúng package Testnet, object type và Move owner.

Panel hỗ trợ khám phá manager đã đăng ký, đọc available/locked/settled, review và ký nạp/rút. Giao diện hiện chưa tạo/register manager khi không tìm thấy manager; builder trong adapter không đồng nghĩa UI onboarding đã hoàn tất. History theo account lưu digest/trạng thái để tiếp tục kiểm tra. Unknown chặn submit trùng; đổi account/network yêu cầu xác minh lại.

Kết quả simulated/prepared chỉ là preflight. Không nạp/rút/lệnh nào được nghiệm thu bằng wallet thật trong bằng chứng hiện có; WHA-11/13/14 còn In Progress. Xem cảnh báo destination, coin/amount, manager, phí và gas trước chữ ký. Không tự khẳng định locked/settled là khả dụng.

**Bằng chứng.** [Panel](../../apps/web/src/components/subaccounts-panel.tsx), [panel tests](../../apps/web/src/components/subaccounts-panel.test.tsx), [adapter](../../apps/web/src/lib/balance-manager.ts), [adapter tests](../../apps/web/src/lib/balance-manager.test.ts), [contract](../engineering/balance-manager.md).
