# Cộng đồng và hoạt động

Menu chính có Dự đoán, Tài sản, Earn, Staking, Giới thiệu và Xếp hạng; menu Thêm có Explorer, Tài khoản phụ, Điểm và Thông báo. `/referrals` tạo/ghi nhận mã gắn với ví đã xác minh; `/leaderboard` đọc hoạt động khớp SUI/DBUSDC; `/points` hiển thị điểm theo kỳ; `/announcements` đọc thông báo. Đây là các tiện ích độc lập với luồng đặt lệnh MVP.

Referral có thể yêu cầu giao dịch ký; chỉ coi thành công khi có xác nhận chain/digest. Leaderboard và points phụ thuộc API/read model, có thể thiếu hoặc stale khi database degraded. Không hiểu điểm, thứ hạng hay volume là tài sản on-chain hoặc khoản thưởng chắc chắn. Announcement là nội dung, không phải xác nhận tích hợp mới.

Demo nội bộ (nếu mở riêng trong luồng demo) không đại diện trạng thái tài khoản Testnet. Các trang phản ánh đúng tình trạng endpoint/component hiện tại; không có bằng chứng tổng quát rằng mọi thao tác community đã được ký thật.

**Bằng chứng.** [Route map](../../apps/web/src/app/[section]/page.tsx), [product routes](../../apps/web/src/lib/product-previews.ts), [referral](../../apps/web/src/components/wallet-referrals.tsx), [leaderboard](../../apps/web/src/components/activity-leaderboard.tsx), [points](../../apps/web/src/components/wallet-points.tsx).
