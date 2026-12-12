# Giao dịch và digest

WhaleDEX lưu trạng thái giao dịch phía client theo ví để tiếp tục theo dõi sau reload. Các trạng thái gồm chờ ký, đã gửi, confirmed, failed, rejected và unknown; rejected có nghĩa ví từ chối trước khi gửi. Digest và link Sui Explorer giúp đối chiếu chain. Submission không đồng nghĩa xác nhận.

**Đường đi.** Sau khi ký Swap/Market/Limit/deposit/withdraw/cancel, theo dõi thông báo trên trang tương ứng; Trade còn có hoạt động gần đây và lịch sử theo ví. `/orders` là đường dẫn cũ, chuyển tới `/trade#account-heading`. API/history là read model dẫn xuất, không thay on-chain state. Không phải mọi lịch sử giao dịch được lập chỉ mục đầy đủ.

Nếu trạng thái unknown hoặc RPC không trả kết quả, giữ digest, tra Explorer/refresh và không gửi lại thao tác có thể tạo giao dịch trùng. Lỗi lưu lịch sử cục bộ/backend không chứng minh chain transaction thất bại. Mất kết nối hoặc đổi ví không được dùng để xóa watcher giao dịch đã gửi. Chưa ghi nhận digest giao dịch nghiệm thu bằng ví thật.

**Bằng chứng.** [Trading transaction hook](../../apps/web/src/components/use-trading-transaction.ts), [history helpers](../../apps/web/src/lib/transaction-history.ts), [history tests](../../apps/web/src/lib/transaction-history.test.ts), [API status route](../../apps/web/src/app/api/transaction-status/[digest]/route.ts).
