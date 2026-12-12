# Tổng quan kiến trúc WhaleDEX

## Phạm vi sản phẩm

WhaleDEX hướng tới một sản phẩm Web3 tài chính toàn diện cho người mới lẫn nhà giao dịch chuyên nghiệp. MVP được chấp nhận là DEX spot không lưu ký trên **Sui Testnet**, dùng **DeepBookV3** làm sổ lệnh và lớp khớp lệnh. Repo còn có trải nghiệm Testnet độc lập và dịch vụ ứng dụng: một số đọc/gửi giao dịch tới giao thức Sui, một số chỉ dùng DB hoặc dữ liệu mẫu. Chúng không mở rộng phạm vi DEX MVP.

## Thành phần

| Thành phần            | Trách nhiệm                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`            | Next.js App Router; UI tiếng Việt, kết nối ví Sui, đọc dữ liệu, dựng giao dịch, review, gọi ví ký và theo dõi digest.              |
| `packages/shared`     | Zod schemas, enum/network/market contracts dùng chung; không chứa bí mật hay phụ thuộc Node-only.                                  |
| `apps/api`            | Fastify: readiness, market/indexer read APIs, Sui account reads, application/session APIs, demo stores và derived portfolio reads. |
| Sui gRPC / DeepBookV3 | Nguồn sự thật về coin, pool, BalanceManager, orders, fills, giao dịch và settlement.                                               |
| DeepBook indexer      | Nguồn dữ liệu lịch sử nến và trades được API chuẩn hóa, có freshness/provenance.                                                   |
| PostgreSQL (tùy chọn) | Lưu document state cho session, alerts và các dịch vụ sandbox. Không phải sổ cái giao dịch DEX.                                    |

API Fastify có thể hoạt động khi storage chưa cấu hình hoặc mất kết nối. Các route cần document store/session sẽ trả lỗi phù hợp; đọc Sui, market và các luồng ví độc lập vẫn tiếp tục. `/ready` báo riêng tình trạng Sui và storage; `/ready/application` chỉ sẵn sàng khi cả Sui lẫn storage `ready`.

## Ranh giới tin cậy

- Ví người dùng giữ private key và ký mọi giao dịch tài sản. Khóa không gửi đến web server hoặc Fastify.
- Client xác minh Testnet, pool allowlist, decimals và quy tắc pool trước khi dựng transaction. Review hiển thị intent và phí mô phỏng trước khi yêu cầu ví ký.
- Fastify đọc chain/indexer và lưu dữ liệu dẫn xuất; không giữ tài sản, không ký và không thay DeepBook làm nguồn sự thật.
- Tách biệt số dư trong ví với available/locked/settled trong BalanceManager.
- Mọi kết quả chain cần phân biệt `confirmed`, `failed` và `unknown`; chưa thấy digest xác nhận không đồng nghĩa thành công.

## Bản đồ route giao diện

| Route thực tế                                | Hành vi và nguồn dữ liệu                                                                                                          | Tài liệu tính năng                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `/`                                          | Trang giới thiệu; có liên kết cũ `/orders` nhưng route đó chuyển tiếp như dòng dưới.                                              | [MVP và phạm vi](../product/mvp-scope.md)                                                        |
| `/trade?market=...`                          | Bàn DeepBook; danh sách market lấy từ SDK và pool Testnet được xác minh. Mặc định `SUI_DBUSDC`.                                   | [Giao dịch và digest](../features/transactions.md), [BalanceManager](../features/subaccounts.md) |
| `/swap?market=...`                           | Swap trực tiếp từ ví qua DeepBook; mặc định `SUI_DBUSDC`.                                                                         | [Swap](../features/swap.md)                                                                      |
| `/markets`                                   | Redirect tới `/trade#markets`.                                                                                                    | [Giao dịch và digest](../features/transactions.md)                                               |
| `/orders`                                    | Redirect tới `/trade#account-heading`.                                                                                            | [Giao dịch và digest](../features/transactions.md)                                               |
| `/assets`                                    | Ví, BalanceManager và portfolio; chain reads kết hợp giá/history dẫn xuất.                                                        | [Danh mục tài sản](../features/portfolio.md)                                                     |
| `/help`                                      | Hướng dẫn sử dụng và nguồn token Testnet.                                                                                         | [Hướng dẫn](../features/support.md)                                                              |
| `/alerts`                                    | Cảnh báo SUI/DBUSDC lấy giá từ fills DeepBook; danh sách gắn với phiên ứng dụng trong DB, không gắn với phiên ví.                 | [Cảnh báo giá](../features/alerts.md)                                                            |
| `/admin`                                     | Quản trị thông báo; cần ví admin được allowlist và storage.                                                                       | [Cộng đồng và thông báo](../features/community.md)                                               |
| `/outcomes`                                  | Component `PredictLive` đọc/giao dịch qua DeepBook Predict Testnet; ngoài MVP spot.                                               | [Dự đoán](../features/predictions.md)                                                            |
| `/outcomes/market/[marketId]`                | Chi tiết market; chấp nhận market ID và query đã được kiểm tra.                                                                   | [Dự đoán](../features/predictions.md)                                                            |
| `/outcomes/portfolio`, `/outcomes/watchlist` | Danh mục và watchlist của phần dự đoán.                                                                                           | [Dự đoán](../features/predictions.md)                                                            |
| `/earn`                                      | Component live dùng ví/gRPC và DeepBook Margin Testnet; API `/v1/demo/earn/*` là sandbox độc lập.                                 | [Earn](../features/earn.md)                                                                      |
| `/staking`                                   | Component live đọc validator/vị thế và dựng giao dịch Sui; API `/v1/demo/staking/*` trả fixture/sandbox.                          | [Staking](../features/staking.md)                                                                |
| `/subAccounts`                               | Tài khoản phụ viết hoa `A`; panel đọc và thao tác BalanceManager trực tiếp trên Sui. API `/v1/demo/subaccounts*` chỉ cho sandbox. | [Tài khoản phụ](../features/subaccounts.md)                                                      |
| `/referrals`                                 | Kết hợp mã giới thiệu ứng dụng lưu trong DB và referral phí DeepBook trên Sui.                                                    | [Cộng đồng và hoạt động](../features/community.md)                                               |
| `/leaderboard`                               | Đọc tối đa 100 fills quan sát được từ DeepBook Testnet indexer; có thể bị cắt. `/v1/demo/leaderboard` là dữ liệu mẫu riêng.       | [Cộng đồng và hoạt động](../features/community.md)                                               |
| `/explorer`                                  | Đọc checkpoint, digest và số dư ví từ Sui Testnet gRPC.                                                                           | [Giao dịch và digest](../features/transactions.md)                                               |
| `/points`                                    | Điểm ứng dụng gắn với địa chỉ đã xác thực và lưu DB; điểm danh cộng điểm nội bộ, không phát hành token/on-chain asset.            | [Cộng đồng và hoạt động](../features/community.md)                                               |
| `/announcements`                             | Đọc nội dung đã xuất bản trong DB; `/v1/demo/announcements` riêng là fixture.                                                     | [Cộng đồng và hoạt động](../features/community.md)                                               |

`/[section]` chỉ sinh các slug có trong `productPreviews` vì `dynamicParams = false`: `outcomes`, `earn`, `staking`, `referrals`, `leaderboard`, `explorer`, `subAccounts`, `points`, `announcements`. Casing `subAccounts` có chữ `A` hoa. Route con `/outcomes/market/[marketId]` là dynamic segment riêng. `/trade/[poolKey]`, `/portfolio` và `/learn/testnet` không tồn tại; market được chọn qua query trên `/trade` và `/swap`.

Nguồn kiểm tra: [route động và danh sách slug](../../apps/web/src/app/%5Bsection%5D/page.tsx), [product previews](../../apps/web/src/lib/product-previews.ts), [orders redirect](../../apps/web/src/app/orders/page.tsx), [markets redirect](../../apps/web/src/app/markets/page.tsx), [trade route test](../../apps/web/src/app/trade/page.test.tsx), [price alert service](../../apps/api/src/alerts.ts), [wallet points service](../../apps/api/src/points.ts).

## Khởi động và cấu hình runtime

`apps/api/src/server.ts` nạp `.env`, kiểm tra cấu hình bằng Zod, tạo storage runtime, dựng `buildApp`, khởi chạy kiểm tra storage/migration nền rồi bắt đầu lắng nghe. Mặc định API là `127.0.0.1:3001`; mạng mặc định đến từ cấu hình dùng chung. SIGINT/SIGTERM đóng Fastify và connection pool. Web kiểm tra cấu hình API/Sui qua env; các proxy Next dùng `API_ORIGIN`. Xem [hướng dẫn chạy local](../operations/local-development.md), [server startup](../../apps/api/src/server.ts) và [env mẫu API](../../apps/api/.env.example).

MVP chỉ bật Sui Testnet. Mainnet/EVM/multichain, bridge, AMM LP, yield, margin/perpetual và custom Move matching engine không thuộc phạm vi đã phê duyệt.
