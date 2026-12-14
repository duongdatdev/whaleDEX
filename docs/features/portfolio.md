# Danh mục tài sản

## Xem số dư

1. Mở **Tài sản** (`/assets`) để xem sáu token được hỗ trợ trong ví: SUI, DBUSDC, DEEP, DBUSDT, WAL và DBTC.
2. Chọn **Hoạt động** để cuộn tới phần hoạt động ngay trên trang này.
3. Chọn **Nạp / Rút** để cuộn tới BalanceManager ngay trên trang này. Market/Limit dùng số dư trong BalanceManager, còn Swap dùng số dư ví.

Số dư ví, khả dụng, đang khóa và đã quyết toán là các số liệu riêng. Tiền đang khóa không phải tiền khả dụng để đặt lệnh. BalanceManager được xác minh theo ví trên Testnet.

| Phần hiển thị                  | Giới hạn                                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Định giá một phần              | Tổng chỉ tính token có giá tham chiếu. Dòng bên dưới ghi số token được định giá trên tổng token có tài sản. |
| Chưa định giá được             | Có tài sản nhưng chưa có giá tham chiếu phù hợp. Đây không phải giá trị bằng 0.                             |
| `0 DBUSDC`                     | Ví không có token để định giá.                                                                              |
| Lãi/lỗ và lịch sử              | Ước tính theo các lệnh khớp có sẵn. Độ phủ có thể thiếu hoặc lịch sử bị giới hạn.                           |
| Cơ sở dữ liệu hoặc lịch sử lỗi | Có thể xuất hiện cảnh báo và phần phân tích không tải được. Số dư trên mạng lưới vẫn là nguồn sự thật.      |

**Bằng chứng:** [Assets route](../../apps/web/src/app/assets/page.tsx), [wallet balances](../../apps/web/src/components/wallet-balances.tsx), [portfolio](../../apps/web/src/components/connected-portfolio.tsx), [tests](../../apps/web/src/components/connected-portfolio.test.tsx), [database banner](../../apps/web/src/components/database-status-banner.tsx).
