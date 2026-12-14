# Staking

## Đường dẫn

1. Chọn **Staking** để mở `/staking` và kết nối ví Sui Testnet.
2. Xem validator cùng vị thế ủy quyền đang có.
3. Nếu stake hoặc hủy ủy quyền, kiểm tra validator, lượng SUI và phí rồi ký trong ví.
4. Theo dõi mã giao dịch và trạng thái. Yêu cầu ủy quyền được xử lý theo kỳ của mạng lưới, không đồng nghĩa số dư thay đổi ngay lập tức.

Staking là tính năng Sui riêng, ngoài MVP spot DeepBook.

| Nguồn                    | Ý nghĩa                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `/staking`               | Đọc trình xác thực/vị thế Testnet và cung cấp luồng ký ví để ủy quyền hoặc hủy ủy quyền. |
| `StakingDemo`            | Component mô phỏng tách biệt. Route `/staking` gắn panel Testnet, không phải demo.       |
| Lỗi hoặc kết quả chưa rõ | Đọc lại dữ liệu hoặc tra mã giao dịch. Không tự ghi nhận vị thế hay lợi nhuận.           |

Test component không chứng minh giao dịch staking thật. Chưa có digest staking được ghi nhận để nghiệm thu.

**Bằng chứng:** [Route dispatch](../../apps/web/src/app/[section]/page.tsx), [panel Testnet](../../apps/web/src/components/staking-panel.tsx), [logic staking](../../apps/web/src/lib/staking.ts), [component tests](../../apps/web/src/components/staking-panel.test.tsx), [component mô phỏng](../../apps/web/src/components/staking-demo.tsx), [demo tests](../../apps/web/src/components/staking-demo.test.tsx).
