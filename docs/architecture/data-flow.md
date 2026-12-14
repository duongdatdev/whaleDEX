# Luồng dữ liệu và giao dịch

```mermaid
flowchart LR
  U[Người dùng] --> W[Next.js web]
  W <--> K[Ví Sui: connect và ký]
  W -->|gRPC đọc / mô phỏng| S[Sui Testnet]
  K -->|submit giao dịch đã ký| S
  S <--> D[DeepBookV3]
  W -->|Next route proxy, khi có| A[Fastify API]
  A -->|gRPC account / book| S
  A -->|candles / trades| I[DeepBook Testnet indexer]
  A -->|document services tùy chọn| P[(PostgreSQL)]
```

## Market data

Danh sách market và coin identity phía web lấy từ `@mysten/deepbook-v3` (`testnetPools`, `testnetCoins`) trong `apps/web/src/lib/deepbook.ts`, kèm allowlist market/decimals trong code và `packages/shared`. Không suy ra coin identity từ ticker hay nhập tuỳ ý. Client xác minh chain là Testnet và địa chỉ pool từ SDK trùng pool được allowlist.

Sổ lệnh trực tiếp và pool params được đọc qua DeepBook SDK/gRPC phía client. Fastify `/v1/markets` và `/book` cũng đọc chain; `/candles` và `/trades` chuẩn hóa dữ liệu DeepBook Testnet indexer. Responses có `source`, `fetchedAt`, `sourceUpdatedAt` và `live | stale | unavailable`; Next `/api/spot-market` là proxy có cache ngắn trong process, không phải dữ liệu chain mới.

## Swap và lệnh spot

1. Client nhận wallet address, kiểm tra network, allowlist market và đọc balances/order book.
2. Swap dùng mô phỏng DeepBook để lấy output, input remainder và DEEP fee; quote gắn wallet, market, expiry 30 giây và minimum output. Mức slippage được giới hạn trong code ở 1%.
3. Order builder đọc tick, lot và minimum size từ pool; lượng tiền được parse thành số nguyên theo decimals, không tính tiền bằng float. Khi quy đổi/round, quy tắc integer division ở phía output/minimum làm tròn xuống; phép tính tác động giá dùng số nguyên/phân số.
4. Client dựng transaction với Sui SDK, mô phỏng và ước tính gas. UI trình bày chi tiết rồi wallet ký và gửi.
5. Sau khi submit, client tra digest và cập nhật UI từ kết quả chain. Nếu lookup chưa cho kết quả chắc chắn, giữ trạng thái `unknown` để người dùng kiểm tra Explorer; không tự gửi lại.

Các spot flows DEX nằm phía client: API không cung cấp endpoint tạo, ký, gửi hay hủy lệnh. Nạp/rút và tạo BalanceManager cũng được dựng trong web và ký bằng ví. BalanceManager shared object giữ coin đã nạp; API reads chỉ trả snapshot kiểm chứng.

## Account reads và lịch sử

Web có thể gọi `/api/account-data/[...path]`, proxy GET sang `/v1/accounts/...`. Fastify kiểm tra định dạng địa chỉ, xác minh BalanceManager thuộc owner bằng chain, rồi đọc wallet balance/manager/orders. History/fills được tổng hợp từ history reader với cửa sổ/giới hạn hữu hạn. Kết quả là dữ liệu đọc, không thay trạng thái on-chain.

## Demo và application services

Một số Next routes `/api/application/[...path]` và `/api/account-demo/[...path]` chuyển tới Fastify demo/session services. Session cookie, alert, referral, points, staking/earn demo và outcomes demo có thể dùng PostgreSQL document store. Đây là persistence của tính năng ứng dụng/demo, tách khỏi nguồn sự thật DEX. Các response demo phải giữ nhãn demo/sandbox; không dùng để khẳng định thanh khoản, khớp lệnh hay lợi suất on-chain.

## Suy giảm và lỗi

- Sui RPC/gRPC lỗi: các chức năng phụ thuộc chain trả unavailable/error; không báo transaction confirmed.
- Indexer lỗi: candle/trade có thể unavailable; DEX transaction và các reads trực tiếp khác không phụ thuộc PostgreSQL/indexer vẫn độc lập.
- PostgreSQL unavailable/migration_failed: storage status phản ánh tình trạng; các dịch vụ dựa trên store có thể trả 503. Những lệnh đọc chain, market data và kết nối ví vẫn có thể hoạt động.
- Timeout, schema không hợp lệ, market không hỗ trợ, địa chỉ/manager không thuộc ví và quote hết hạn được trả thành lỗi có mã/trạng thái tương ứng; UI cần giữ rõ stale, rejected, failed hoặc unknown.
