# WhaleDEX

WhaleDEX là ứng dụng giao dịch Spot trên **Sui Testnet** với sổ lệnh DeepBookV3 và giao diện tiếng Việt. Người dùng giữ tài sản và ký giao dịch bằng ví Sui của mình. Chỉ sử dụng token thử nghiệm.

[Đọc tài liệu](docs/README.md) · [Chạy trên máy cá nhân](docs/operations/local-development.md) · [Xem mức độ kiểm chứng](docs/testing/traceability.md)

## Chọn luồng theo nhu cầu

| Bạn muốn làm gì?               | Điểm bắt đầu                                                                                       | Cần kiểm tra                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Đổi token lần đầu              | [Kết nối ví](docs/features/wallet.md) rồi mở [Swap](docs/features/swap.md)                         | Đúng mạng, đúng loại token, phí và lượng nhận tối thiểu                       |
| Đặt lệnh mua hoặc bán          | [Tài khoản giao dịch](docs/engineering/balance-manager.md) và [bàn Spot](docs/features/trading.md) | Số dư khả dụng, cặp giao dịch, giá và lượng có thể khớp                       |
| Đối chiếu số dư và lãi lỗ      | [Tài sản](docs/features/portfolio.md)                                                              | Phạm vi ví hoặc tài khoản, giá còn thiếu và độ đầy đủ của lịch sử             |
| Đã gửi nhưng chưa biết kết quả | [Kiểm tra giao dịch](docs/features/transactions.md)                                                | Tra lại mã giao dịch trước khi quyết định gửi tiếp để tránh thực hiện hai lần |

**Swap dùng số dư trong ví.** Market và Limit dùng token đã nạp vào tài khoản DeepBook (BalanceManager). Giữ SUI trong ví để trả gas. Tên token giống nhau chưa đủ để xác định đúng tài sản. Xem [hướng dẫn Testnet](docs/testing/testnet-verification.md) để kiểm tra loại token và nguồn cấp.

## Chạy nhanh

Cài Node.js 24 và pnpm 11.19.0 theo [cấu hình dự án](package.json). Từ thư mục gốc chạy lần lượt:

```sh
pnpm install --frozen-lockfile
pnpm --filter @whaledex/shared build
pnpm dev
```

Mở [WhaleDEX](http://localhost:3000), [hướng dẫn trong ứng dụng](http://localhost:3000/help) hoặc [API health](http://127.0.0.1:3001/health). Các luồng ví độc lập có thể chạy khi chưa cấu hình PostgreSQL. Phiên xác minh, lịch sử lưu trên máy chủ và cảnh báo cần lưu trữ khả dụng. Xem [thiết lập PostgreSQL](docs/operations/local-development.md) và [xử lý sự cố](docs/operations/troubleshooting.md).

## Phạm vi phát hành

[Tầm nhìn](docs/product/vision.md) hướng đến nền tảng tài chính Web3 toàn diện cho người mới và trader chuyên nghiệp. [MVP](docs/product/mvp-scope.md) tập trung vào DEX. Các phân hệ như Dự đoán, Earn và Staking có mã tích hợp Testnet và phần mô phỏng riêng. [Lộ trình](docs/product/roadmap.md) phân biệt những gì đã có trong repo với điều kiện phát hành sau MVP.

**MVP còn chờ xác minh giao dịch đã ký.** Mỗi luồng giao dịch cần mã triển khai, kiểm thử đạt và bằng chứng kết quả trên Sui Testnet. Xem [hồ sơ WHA-10](docs/testing/testnet-verification.md) trước khi công bố trạng thái hoàn thành.

## Phát triển và kiểm tra

| Thư mục                             | Trách nhiệm                                            |
| ----------------------------------- | ------------------------------------------------------ |
| [apps/web](apps/web/)               | Next.js App Router, giao diện, ví và giao dịch         |
| [apps/api](apps/api/)               | Fastify, dữ liệu thị trường, phiên và dịch vụ ứng dụng |
| [packages/shared](packages/shared/) | Schema Zod và kiểu dữ liệu dùng chung                  |
| [packages/config](packages/config/) | Cấu hình TypeScript, ESLint và Prettier                |

Tạo nhánh riêng từ `main`, giữ mỗi thay đổi độc lập trong một Conventional Commit và mở pull request về `main`. Xem [quy tắc làm việc](AGENTS.md), [thiết kế](DESIGN.md) và [kiến trúc](docs/architecture/overview.md).

Trước khi bàn giao, chạy `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` và `pnpm build`. [Hướng dẫn kiểm thử](docs/testing/strategy.md) nêu cách chạy riêng PostgreSQL, Playwright và kiểm tra chỉ đọc trên Testnet.
