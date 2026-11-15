# WhaleDEX — Lộ trình Sui Testnet + DeepBookV3

Tài liệu này quy định thứ tự triển khai cho [PRD 3.0](prd-whaledex.md) và [ADR-0003](adr/0003-sui-deepbook-mvp.md). Mục tiêu là spot DEX không lưu ký trên Sui Testnet, dùng DeepBookV3 làm liquidity và matching layer.

## 1. Nguyên tắc

- Chỉ Sui Testnet trong MVP; không triển khai EVM/Sepolia song song.
- Người dùng tự ký; API không giữ khóa và không có quyền rút tài sản.
- DeepBook/Sui là nguồn sự thật; cache/database chỉ là dữ liệu dẫn xuất.
- Dùng `@mysten/dapp-kit-react`, `@mysten/sui` và `@mysten/deepbook-v3` hiện hành.
- Không tự xây matching engine hoặc publish Move package trong MVP.
- Mỗi lát cắt phải có test, kiểm chứng và commit riêng trước lát cắt kế tiếp.

## 2. Trạng thái hiện tại

Đã có monorepo, Sui gRPC/env, health/readiness/catalog API, kết nối ví Sui và số dư SUI, DBUSDC, DEEP. Luồng swap DeepBook Testnet hỗ trợ quote, mô phỏng, xem lại tác động giá, yêu cầu ký và theo dõi digest. Pool, metadata và quote đã được kiểm tra chỉ đọc trên Testnet ngày 2026-11-08. Xem [bằng chứng Testnet](testnet-verification.md).

Bàn Spot có BalanceManager, nạp/rút, lệnh Market có giá bảo vệ, Limit, Post-only, lệnh mở, khớp một phần và hủy lệnh. Test tự động dùng fixture để kiểm tra các luồng này, bao gồm vô hiệu quote khi đổi ví hoặc mạng. Chữ ký và giao dịch tài sản bằng ví Testnet thật, kiểm tra trực quan trình duyệt và lịch sử giao dịch đầy đủ vẫn nằm trong phạm vi nghiệm thu.

## 3. Kiến trúc mục tiêu

```text
Browser + Sui Wallet
        │
        ▼
Next.js web ─────────────► Sui gRPC / DeepBookV3
        │                         │
        │ public derived reads    │ on-chain state/events
        ▼                         ▼
Fastify API/cache ◄──────── optional indexer
        │
        └── PostgreSQL only when history/chart requires persistence
```

Ranh giới trách nhiệm:

- **Web:** wallet, form state, intent review, signing, transaction tracking.
- **Shared:** network/market schemas, amount types, error contracts; không chứa secret.
- **API:** health/readiness, cache/index/history, request validation và observability.
- **DeepBook/Sui:** custody rules, order state, matching, fills và settlement.

## 4. Lộ trình theo lát cắt

### Giai đoạn 0 — Đồng bộ quyết định và baseline

- [x] Ghi ADR-0003 và đồng bộ PRD, roadmap, README, Chapter 3.
- [x] Chạy baseline format/lint/typecheck/test/build khi tích hợp các nhánh ngày 2026-11-03.
- [ ] Chốt tiêu chí nghiệm thu cho market đầu tiên và các dependency DEP-01..DEP-05.

Nghiệm thu: không còn tài liệu hiện hành mô tả EVM/Sepolia là phạm vi mục tiêu; tài liệu lịch sử được đánh dấu rõ.

### Giai đoạn 1 — Cấu hình Sui

- [x] Thay chain ID số và EVM registry bằng network schema `testnet | mainnet` phù hợp Sui.
- [x] Đặt Testnet là network duy nhất được bật giao dịch.
- [x] Cấu hình public gRPC endpoint và Sui Explorer; fallback provider vẫn thuộc DEP-01.
- [x] Cập nhật env, API catalog, shared exports và toàn bộ test liên quan.

Nghiệm thu: config sai/thiếu bị từ chối; API và web thống nhất network; không còn EVM registry trong runtime MVP.

Commit dự kiến: `refactor(networks): replace EVM registry with Sui configuration`

### Giai đoạn 2 — Ví và public reads

- [x] Thêm `@mysten/sui` và cấu hình `SuiGrpcClient` cho API/web với Testnet mặc định.
- [x] Thêm URL override, timeout, readiness và test lỗi provider/network mismatch.
- [x] Thêm `@mysten/dapp-kit-react`, wallet provider và connect/disconnect flow.
- [x] Xử lý đổi ví/mạng, từ chối kết nối và thiếu ví tương thích.
- [x] Hiển thị số dư ví SUI, DBUSDC và DEEP theo đúng decimals, bỏ kết quả cũ khi đổi tài khoản và đánh dấu số dư cũ khi tải lại thất bại.

Nghiệm thu: kết nối ví Testnet, đổi account làm mới đúng dữ liệu và ứng dụng không nhận private key.

Commit dự kiến: `feat(wallet): add Sui wallet connection`

### Giai đoạn 3 — DeepBook market data

- [x] Thêm `@mysten/deepbook-v3` và adapter tại `apps/web/src/lib/deepbook.ts`.
- [x] Đối chiếu pool SUI/DBUSDC, coin type từ SDK với registry Testnet.
- [x] Đọc pool metadata, các mức bid/ask và timestamp; làm mới thủ công.
- [x] Xây loading, empty, stale và error states; không dựng volume/price giả.

Nghiệm thu: một market Testnet đã xác minh hiển thị dữ liệu có nguồn và lỗi tách biệt.

Commit dự kiến: `feat(markets): integrate DeepBook spot market data`

### Giai đoạn 4 — Market order

Bàn Spot tại `/trade` dùng BalanceManager cho Market có giá bảo vệ (IOC), Limit và Post-only. Luồng đổi trực tiếp từ ví nằm tại `/swap`. Bản demo tại `/trade?mode=demo` dùng dữ liệu mẫu và chỉ cho xem lại lệnh. Kiểm thử ký và đối chiếu phần khớp bằng ví Testnet thật vẫn là bước nghiệm thu riêng.

- [x] Form swap hai chiều với amount validation, lot/minimum size ở cả hai chiều và gas reserve; mô phỏng kiểm tra điều kiện on-chain.
- [x] Quote/preflight, minimum output theo slippage, phí DEEP/gas và review intent.
- [x] Tích hợp yêu cầu ký qua ví, theo dõi digest và link Explorer; chờ kiểm thử ví thật.
- [x] Làm mới số dư và sổ lệnh sau xác nhận; giữ digest gần nhất để kiểm tra sau khi tải lại.
- [x] Ước tính tác động giá so với mid-price, hiển thị nguồn tham chiếu và yêu cầu xác nhận khi tác động bất lợi vượt 1%.
- [ ] Kiểm thử chữ ký và giao dịch end-to-end bằng token Testnet; chuẩn bị DBUSDC/DEEP cho ví thử nghiệm.
- [ ] Hoàn thiện lịch sử giao dịch đầy đủ.

Nghiệm thu: connect → quote → review → sign → confirmed chạy end-to-end bằng token Testnet; rejected/failed/unknown không bị báo thành công.

Commit dự kiến: `feat(trade): support DeepBook market orders`

### Giai đoạn 5 — Limit order và trading account

- [x] Tích hợp BalanceManager, nạp và rút, xác minh package, loại đối tượng, trạng thái chia sẻ và chủ ví. Số lượng dùng số nguyên và kiểm tra SUI dự phòng gas.
- [x] Limit và post-only order với tick/lot/minimum validation; giới hạn thời hạn 1 giờ, 24 giờ hoặc 7 ngày.
- [x] Open orders, partial fills và cancel; huỷ có review, kiểm tra lại lệnh on-chain và thu phần đã quyết toán về Manager.
- [x] Tách wallet balance, available, locked và settled balance trong UI.

Đã kiểm tra bằng unit/component tests và build. Chưa ký giao dịch thật trên Testnet; việc triển khai code không tự đóng acceptance end-to-end. Tiền được nạp vào BalanceManager sẽ nằm trong shared object cho đến khi người dùng rút; ticket Testnet beta còn mở ở giai đoạn 7.

Các commit đã tạo riêng cho slice giao dịch: `2a22e7b`, `89de006`, `df0c5f4`, `4f3f6f7`.

### Giai đoạn 6 — History, chart và API read model

- [ ] Đánh giá direct reads/DeepBook indexer trước khi thêm database.
- [ ] Thêm API có cursor cho fills/history nếu UI thực sự cần.
- [ ] Thêm PostgreSQL chỉ cho read model dẫn xuất.
- [ ] Xây candlestick/chart từ nguồn có freshness và provenance rõ.

Nghiệm thu: indexer outage không làm mất khả năng rút/hủy qua protocol; dữ liệu stale được gắn nhãn.

Commit dự kiến: `feat(api): index DeepBook trading activity`

### Giai đoạn 7 — Hardening và Testnet beta

- [ ] Test rounding, decimals, tick/lot, stale quote và race condition.
- [ ] Test rejected signature, insufficient balance/gas, RPC outage và reload recovery.
- [ ] Kiểm tra keyboard, screen reader, mobile và reduced motion.
- [ ] Thêm monitoring, redacted logs, dependency review và runbook Testnet.

Nghiệm thu: toàn bộ release gate trong PRD đạt và không còn lỗi nghiêm trọng đã biết trong luồng tài sản.

Commit dự kiến: `test(trade): cover Sui spot trading flows`

## 5. API dự kiến

Chỉ thêm endpoint khi có consumer thực tế:

| Endpoint                           | Mục đích                               |
| ---------------------------------- | -------------------------------------- |
| `GET /health`                      | Liveness hiện có                       |
| `GET /ready`                       | Đã có: kiểm tra kết nối và network Sui |
| `GET /v1/networks`                 | Sui network metadata và release status |
| `GET /v1/markets`                  | Allowlisted DeepBook markets           |
| `GET /v1/markets/:id/book`         | Cached public order-book read nếu cần  |
| `GET /v1/wallets/:address/history` | Derived history có cursor nếu cần      |

API không nhận private key, không ký hoặc tự submit transaction thay người dùng. Transaction builders ưu tiên chạy ở client bằng SDK chính thức; mọi server-built payload phải được client kiểm tra đầy đủ trước khi ký.

## 6. Test và release workflow

Ưu tiên test phạm vi hẹp trước, sau đó chạy:

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

- Unit: amount, decimals, tick/lot, schema và state transitions.
- Integration: Sui client/DeepBook adapter với fixture và Testnet smoke test tách khỏi CI ổn định.
- UI: wallet states, order review, async races và accessibility.
- E2E: connect → order → digest → confirmed → refreshed state trên production build.

Public Testnet/RPC không phải dependency bắt buộc của unit CI. Mock test không chứng minh deployment hoặc thanh khoản thực tế.

## 7. Sau MVP

Sui Mainnet chỉ được cân nhắc sau Testnet beta và cần ADR/PRD riêng. EVM/multi-chain không bị cấm vĩnh viễn, nhưng chỉ được mở lại khi có nhu cầu sản phẩm, protocol cụ thể, threat model và nguồn lực vận hành; không giữ code EVM chưa dùng trong MVP chỉ để “phòng tương lai”.
