# Đổi token từ ví

## Cách thực hiện

1. Mở **Swap** trên thanh điều hướng. Trang `/swap` dùng trực tiếp token trong ví, không cần chuyển token vào BalanceManager.
2. Ở **Cặp giao dịch**, chọn một cặp có sẵn. Danh sách lấy từ DeepBook SDK, mặc định là SUI/DBUSDC.
3. Nhập **Số lượng** coin đang gửi, chọn mức **Trượt giá tối đa**, rồi dùng nút ⇅ **Đảo chiều giao dịch** nếu muốn đổi chiều. Nút này xóa số lượng đã nhập.
4. Chọn **Lấy quote & mô phỏng**. Kiểm tra cặp, coin gửi/nhận, lượng tối thiểu nhận, phần dư, phí DEEP, gas SUI và thời gian còn hiệu lực.
5. Nếu thông tin đúng, chọn xác nhận để mở ví và tự ký. Chờ trạng thái trên chain trước khi coi là hoàn tất.

## Khi có sự cố

| Trạng thái hoặc tình huống                      | Việc cần làm                                                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chưa kết nối hoặc sai mạng                      | Kết nối ví hỗ trợ Sui và chọn Testnet. Token Testnet không có giá trị tiền thật.                                                                                                            |
| Thiếu số dư, thanh khoản hoặc RPC không trả lời | Không ký. Kiểm tra số dư/market hoặc thử đọc lại khi kết nối hoạt động.                                                                                                                     |
| Quote hết hạn hoặc đổi ví/mạng                  | Lấy quote và mô phỏng lại trước khi ký.                                                                                                                                                     |
| Từ chối ký                                      | Giao dịch chưa được gửi. Sửa thông tin nếu cần rồi bắt đầu lại.                                                                                                                             |
| Đã gửi nhưng chưa rõ kết quả                    | Dùng mã giao dịch để kiểm tra trên Explorer hoặc làm mới trạng thái. Nút **Tiếp tục dù có nguy cơ gửi trùng** cho phép người dùng tiếp tục sau khi cân nhắc, mã cũ vẫn được giữ để tra cứu. |
| Đã xác nhận                                     | Đối chiếu digest và số dư mới. Chỉ trạng thái xác nhận on-chain là hoàn tất.                                                                                                                |

**Phân biệt môi trường.** `/swap` là luồng ví thật trên Sui Testnet. Tham số `?mode=demo` hiện không bật mô phỏng trên `/swap` hay `/trade`. Các trang vẫn hiển thị luồng thật, vì vậy chỉ ký nếu chủ ý gửi giao dịch Testnet. Component demo Swap được kiểm tra riêng, không phải trang demo được nối vào route này. Quote và test tự động không phải giao dịch đã ký. Chưa có digest Swap được ký và xác nhận bằng ví thật trong hồ sơ nghiệm thu. WHA-10 vẫn In Progress.

**Bằng chứng:** [Swap page](../../apps/web/src/app/swap/page.tsx), [client](../../apps/web/src/app/swap/swap-page-client.tsx), [bộ xử lý giao dịch](../../apps/web/src/components/trade-desk.tsx), [component demo tách biệt](../../apps/web/src/components/swap-demo.tsx), [test giao diện](../../apps/web/src/app/swap/swap-page-client.test.tsx), [kiểm chứng Testnet](../testing/testnet-verification.md).
