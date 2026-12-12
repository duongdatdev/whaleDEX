# Cảnh báo giá

**Đường đi.** Menu Cảnh báo → `/alerts`. Theo dõi ngưỡng giá SUI/DBUSDC dựa trên giao dịch đã khớp trên DeepBook Testnet; tạo/ngừng theo dõi từ trang. Monitor được gắn trong layout để có thể báo trạng thái ngoài trang alert.

Giá sự kiện/last fill không phải quote thực thi hay bảo đảm lệnh sẽ khớp. Cảnh báo cần nguồn fills và backend; trễ, mất kết nối hoặc database degraded có thể làm chậm thông báo. UI cần thể hiện loading/error và không phát sinh alert dựa trên giá giả. Cảnh báo không tự đặt lệnh và không tự ký giao dịch.

Giữ giới hạn SUI/DBUSDC hiện tại; không diễn giải thành alert đa market. Test component/API kiểm chứng logic, không bảo đảm delivery tức thời trên production. Chưa có số liệu SLA/độ trễ được xác minh.

**Bằng chứng.** [Page](../../apps/web/src/app/alerts/page.tsx), [component/monitor](../../apps/web/src/components/price-alerts.tsx), [UI tests](../../apps/web/src/components/price-alerts.test.tsx), [API alert tests](../../apps/api/src/alerts.test.ts), [database banner](../../apps/web/src/components/database-status-banner.tsx).
