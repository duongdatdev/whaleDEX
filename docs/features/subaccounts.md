# Tài khoản phụ và BalanceManager

## Dùng tài khoản giao dịch

1. Mở **Tài khoản phụ** trong menu **Thêm** (`/subAccounts`) và kết nối ví Sui Testnet.
2. Nếu chưa có manager, chọn **Tạo tài khoản**, kiểm tra thông tin rồi ký giao dịch tạo.
3. Sau khi giao dịch tạo được xác nhận, kiểm tra giao dịch đăng ký riêng rồi ký. Manager chỉ dùng được sau khi xuất hiện trong danh sách đã xác minh.
4. Xem riêng số dư khả dụng, đang khóa và đã quyết toán. Market/Limit dùng manager, Swap dùng ví.
5. Trước khi nạp hoặc rút, kiểm tra coin, số lượng, manager, ví nhận, gas và mạng trong bản xem lại.
6. Ký trong ví rồi lưu mã giao dịch để theo dõi. Nếu kết quả chưa rõ, tra mã trước khi gửi thao tác khác.

BalanceManager là tài khoản trên mạng lưới dùng với DeepBook, không phải ví do WhaleDEX giữ. Giao diện hỗ trợ tạo và đăng ký manager bằng hai giao dịch ký riêng. Mỗi manager được xác minh theo package Testnet và ví sở hữu trước khi dùng.

| Trạng thái                   | Cách xử lý                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Tạo tài khoản                | Chờ xác nhận, sau đó xem lại và ký giao dịch đăng ký riêng.                                                                              |
| Thiếu số dư hoặc gas         | Nạp đúng coin hoặc bổ sung SUI gas rồi đọc lại.                                                                                          |
| Đã gửi nhưng chưa rõ kết quả | Kiểm tra mã giao dịch. Giao diện chặn thao tác trùng theo mặc định, đồng thời cho phép người dùng chọn tiếp tục dù có nguy cơ gửi trùng. |
| Đang khóa/đã quyết toán      | Đây không phải số dư khả dụng. Không cộng vào tiền có thể đặt lệnh.                                                                      |

Unit/component tests dùng dữ liệu giả lập. Chưa có tạo, đăng ký, nạp/rút hoặc lệnh được nghiệm thu bằng ví thật. WHA-11/13/14 vẫn In Progress.

**Bằng chứng:** [Panel](../../apps/web/src/components/subaccounts-panel.tsx), [panel tests](../../apps/web/src/components/subaccounts-panel.test.tsx), [adapter](../../apps/web/src/lib/balance-manager.ts), [adapter tests](../../apps/web/src/lib/balance-manager.test.ts), [hợp đồng](../engineering/balance-manager.md).
