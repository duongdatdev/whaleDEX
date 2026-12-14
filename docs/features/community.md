# Cộng đồng và tiện ích

## Mở trang

1. Chọn **Giới thiệu** hoặc **Xếp hạng** trên thanh điều hướng chính.
2. Trong menu **Thêm**, mở **Explorer**, **Tài khoản phụ**, **Điểm** hoặc **Thông báo**.
3. Trang **Giới thiệu** có hai tính năng riêng: mã mời WhaleDEX thuộc hồ sơ ứng dụng gắn với địa chỉ ví đã xác minh, referral phí DeepBook là thao tác on-chain cần ví ký.
4. `/leaderboard` hiển thị hoạt động khớp SUI/DBUSDC. `/points` hiển thị sổ điểm danh gắn với ví đã xác minh. `/announcements` hiển thị thông báo.

| Tính năng             | Nguồn và giới hạn                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| Mã mời WhaleDEX       | Bản ghi dịch vụ gắn với địa chỉ ví. Không phải giao dịch on-chain.                                |
| Referral phí DeepBook | Luồng riêng trên Sui Testnet, cần chữ ký ví. Test không chứng minh giao dịch thật.                |
| Điểm                  | Bản ghi ứng dụng gắn với ví đã xác minh, không phải token. Điểm danh tối đa một lần mỗi ngày UTC. |
| Xếp hạng              | Đọc hoạt động khớp từ dữ liệu dịch vụ, có thể thiếu khi dịch vụ/cơ sở dữ liệu lỗi.                |
| Thông báo             | Nội dung sản phẩm, không phải xác nhận giao dịch hay tích hợp mới.                                |

Các tiện ích này nằm ngoài luồng đặt lệnh MVP. Điểm, thứ hạng và khối lượng không đồng nghĩa tài sản trên mạng lưới hay phần thưởng chắc chắn.

**Bằng chứng:** [Route map](../../apps/web/src/app/[section]/page.tsx), [danh sách trang](../../apps/web/src/lib/product-previews.ts), [mã mời](../../apps/web/src/components/wallet-referrals.tsx), [referral phí DeepBook](../../apps/web/src/components/spot-referral.tsx), [API referral tests](../../apps/api/src/wallet-referrals.test.ts), [xếp hạng tests](../../apps/api/src/activity-leaderboard.test.ts), [điểm tests](../../apps/api/src/points.test.ts).
