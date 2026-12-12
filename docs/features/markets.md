# Thị trường

**Đường đi.** Header Trade → `/trade#markets`; chọn market trên Trade desk. Trang `/markets` cũ chuyển hướng tới anchor này. Market allowlist lấy từ DeepBook SDK; UI hiển thị metadata, sổ lệnh, bid/ask, giá khớp gần nhất và thời điểm/nguồn dữ liệu. Có thể tải lại dữ liệu.

**Nguồn và giới hạn.** Đây là public read từ Sui Testnet/DeepBookV3, không phải dữ liệu mẫu của demo Trade. Chỉ market đã cấu hình/kiểm tra mới dùng được; không tự thêm coin hoặc pool. Pool/quote đã được kiểm tra chỉ đọc trong [bằng chứng Testnet](../testing/testnet-verification.md), nhưng thanh khoản có thể đổi và probe không chứng minh giao dịch được thực hiện.

**Trạng thái.** Loading, empty, stale và lỗi hiển thị tách biệt. Khi market read lỗi, dữ liệu cũ không được dùng để ký lệnh. Một trang hoặc biểu đồ có thể thiếu dữ liệu; không suy diễn volume hay giá thay thế.

**Bằng chứng.** [Trade desk](../../apps/web/src/components/trade-desk.tsx), [market adapter](../../apps/web/src/lib/deepbook.ts), [market panels](../../apps/web/src/components/spot-market-panels.tsx), [tests](../../apps/web/src/components/spot-market-panels.test.tsx), [market data tests](../../apps/web/src/lib/spot-market-data.test.ts).
