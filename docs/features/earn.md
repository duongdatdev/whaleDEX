# Earn

## Đường dẫn

1. Chọn **Earn** để mở `/earn`.
2. Kết nối ví Sui Testnet để đọc vị thế DeepBook Margin.
3. Nếu thao tác cung cấp/rút thanh khoản, ký quỹ, vay hoặc trả DBUSDC khả dụng, kiểm tra coin, số lượng, phí và mạng trong bản xem lại.
4. Chỉ coi thao tác hoàn tất sau khi mạng lưới xác nhận. Dùng mã giao dịch để kiểm tra nếu trạng thái chưa rõ.

Đây là tích hợp DeepBook Margin Testnet riêng, ngoài MVP spot DEX và không phải staking.

| Trang                  | Cách hiểu                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/earn`                | Trang đọc dữ liệu DeepBook Margin Testnet và có thao tác ký bằng ví. Việc có giao diện không chứng minh giao dịch đã được ký.                         |
| `EarnDemo`             | Component mô phỏng tách biệt. Route `/earn` gắn `EarnLive`, không phải demo. Không dùng kết quả mô phỏng/test để kết luận có khoản vay hay lợi nhuận. |
| Lỗi hoặc dữ liệu trống | Không suy ra số dư, APY hay khoản vay bằng không. Đọc lại khi nguồn hoạt động.                                                                        |

Chưa có giao dịch Earn được ghi nhận để nghiệm thu bằng ví thật. Sản phẩm nằm ngoài MVP WhaleDEX.

**Bằng chứng:** [Route](../../apps/web/src/app/[section]/page.tsx), [Earn Testnet](../../apps/web/src/components/earn-live.tsx), [loader](../../apps/web/src/components/testnet-product-loaders.tsx), [logic và test](../../apps/web/src/lib/earn-live.test.ts), [component mô phỏng](../../apps/web/src/components/earn-demo.tsx), [demo tests](../../apps/web/src/components/earn-demo.test.tsx).
