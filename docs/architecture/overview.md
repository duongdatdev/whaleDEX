# Tổng quan kiến trúc WhaleDEX

## Phạm vi sản phẩm

WhaleDEX hướng tới một sản phẩm Web3 tài chính toàn diện cho người mới lẫn nhà giao dịch chuyên nghiệp. MVP đang được chấp nhận và triển khai là DEX spot không lưu ký trên **Sui Testnet**, dùng **DeepBookV3** làm sổ lệnh và lớp khớp lệnh. Các mục staking/earn, dự đoán, điểm, referral và leaderboard trong repo là khu vực demo/sandbox hoặc dịch vụ ứng dụng riêng; chúng không mở rộng phạm vi DEX MVP và không được hiểu là sản phẩm DeFi on-chain đã phát hành.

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

## Route UI đang có

| Route                                                                                            | Vai trò hiện tại                                                                                                     |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `/`                                                                                              | Landing và các lối vào sản phẩm.                                                                                     |
| `/trade`                                                                                         | Bàn giao dịch DeepBook, market chọn qua `?market=`; mặc định `SUI_DBUSDC`.                                           |
| `/swap`                                                                                          | Swap trực tiếp từ ví; mặc định `SUI_DBUSDC`.                                                                         |
| `/markets`                                                                                       | Legacy entry chuyển hướng đến `/trade#markets`.                                                                      |
| `/orders`, `/assets`, `/help`                                                                    | Lệnh, tài sản và hướng dẫn.                                                                                          |
| `/[section]`                                                                                     | Route động một đoạn dùng cho legacy; component redirect đến `/trade#markets`. Route cụ thể ở trên được Next ưu tiên. |
| `/outcomes/market/[marketId]`, `/outcomes/portfolio`, `/outcomes/watchlist`, `/alerts`, `/admin` | Khu vực phụ/demo hoặc quản trị; không phải giao dịch spot on-chain.                                                  |

Đây không phải route `/trade/[poolKey]`; market hiện được chọn bằng query parameter trên `/trade` và `/swap`.

## Khởi động và cấu hình runtime

`apps/api/src/server.ts` nạp `.env`, parse cấu hình bằng Zod, tạo storage runtime, `buildApp`, khởi chạy storage probe/migrations nền rồi listen. Giá trị mặc định API là `127.0.0.1:3001`; mặc định `DEFAULT_SUI_NETWORK` theo shared config. SIGINT/SIGTERM đóng Fastify và pool. Web cấu hình API và Sui qua env đã parse; các proxy Next dùng `API_ORIGIN`. Xem [runbook local](../operations/local-development.md) và `.env.example` tương ứng.

MVP chỉ bật Sui Testnet. Mainnet/EVM/multichain, bridge, AMM LP, yield, margin/perpetual và custom Move matching engine không thuộc phạm vi đã phê duyệt.
