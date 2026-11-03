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

Đã có monorepo, Sui gRPC/env, health/readiness/catalog API, landing page tích hợp kết nối ví Sui, số dư SUI/DBUSDC/DEEP và luồng swap DeepBook Testnet: quote → mô phỏng → review → yêu cầu ký → theo dõi digest. Review hiển thị tác động giá so với mid-price best bid/ask, nguồn và thời điểm sổ lệnh; impact bất lợi trên 1% cần xác nhận. Lot/minimum được kiểm tra cho cả hai chiều và minimum output được đưa vào transaction. Pool, metadata và quote đã kiểm tra lại chỉ đọc trên Testnet ngày 2026-11-08; xem [bằng chứng Testnet](testnet-verification.md). Adapter BalanceManager Testnet có builder create/share/register, trích ID, tìm manager, xác minh package/type/owner/capability, đọc số dư ví/khả dụng/đang khóa/đã quyết toán và chuẩn bị/mô phỏng deposit/withdraw bằng bigint. UI trading account đã chọn manager được đăng ký, review/ký nạp rút và theo dõi digest; hiện mới có test fixture, chưa có giao dịch tài sản ký bằng ví thật. Adapter limit order SUI/DBUSDC đã có preflight số dư/gas, validation tick/lot/minimum, kiểm tra phí qua khả năng đặt lệnh on-chain và mô phỏng GTC/IOC/FOK/POST_ONLY. Adapter open orders đọc BCS số nguyên chính xác cho đúng BalanceManager đã xác minh, tính phần còn lại sau partial fill và chuẩn bị/mô phỏng hủy bằng `cancelLiveOrder`. UI Lệnh đang mở đã có trạng thái partial fill, dữ liệu cũ/lỗi, review/ký hủy, digest và tải lại sau xác nhận; hiện mới có test fixture, chưa có digest Testnet hoặc peer review. UI limit/post-only đã có form GTC/IOC/FOK/POST_ONLY, preflight, review intent/phí, ký ví và theo dõi digest với test fixture; chưa có digest Testnet hoặc peer review. UI tạo/đăng ký manager và lịch sử đầy đủ chưa triển khai. Chưa nghiệm thu swap end-to-end bằng ví thật và chưa kiểm tra trực quan trình duyệt; MVP chưa đạt release gate.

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
- [x] Xử lý account/network change, rejected connection và missing wallet; quote cũ bị vô hiệu.
- [x] Đọc SUI, DBUSDC và DEEP từ allowlist, đúng decimals; giữ và gắn nhãn dữ liệu cũ khi refresh lỗi.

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

- [x] Form swap hai chiều với amount validation, lot/minimum size cho cả hai chiều và gas reserve; mô phỏng kiểm tra điều kiện on-chain.
- [x] Quote/preflight, minimum output theo slippage, phí DEEP/gas và review intent.
- [x] Ước tính price impact so với mid-price best bid/ask của sổ lệnh; ghi nguồn/định nghĩa và yêu cầu xác nhận khi impact bất lợi vượt 1%.
- [x] Tích hợp yêu cầu ký qua ví, theo dõi digest và link Explorer; chờ kiểm thử ví thật.
- [x] Refresh số dư SUI/DBUSDC/DEEP và book sau confirmed result; lưu digest gần nhất để kiểm tra lại sau reload.
- [ ] Kiểm thử chữ ký và giao dịch end-to-end bằng token Testnet; chuẩn bị DBUSDC/DEEP cho ví thử nghiệm.
- [ ] Lịch sử giao dịch đầy đủ.

Nghiệm thu: connect → quote → review → sign → confirmed chạy end-to-end bằng token Testnet; rejected/failed/unknown không bị báo thành công.

Commit dự kiến: `feat(trade): support DeepBook market orders`

### Giai đoạn 5 — Limit order và trading account

- [x] Thêm adapter Testnet để tạo/chia sẻ, trích ID từ kết quả ví, đăng ký/tìm manager theo registry, xác minh package/type/owner/capability và chuẩn bị/mô phỏng deposit/withdraw bằng bigint; hợp đồng FE ở [BalanceManager contract](balance-manager-contract.md).
- [x] Thêm panel trading account để chọn manager đã đăng ký và xác minh, đọc số dư ví/khả dụng/đang khóa/đã quyết toán, review nạp/rút trước khi ký và theo dõi trạng thái/digest.
- [ ] Thêm UI tạo/đăng ký manager; lấy digest deposit/withdraw bằng ví Testnet, đối chiếu số dư on-chain và peer review trước khi đóng WHA-13/WHA-14.
- [ ] Limit/post-only UI đã có form GTC/IOC/FOK/POST_ONLY, preflight, review phí/intent, ký ví và theo dõi digest; còn digest Testnet, đối chiếu order ID/status và peer review.
- [x] Adapter đọc open orders theo BalanceManager đã xác minh, giữ nguyên số nguyên BCS, tính partial fill và chuẩn bị/mô phỏng `cancelLiveOrder`; test fixture bao gồm sai manager, lệnh đã đóng và lỗi mô phỏng.
- [ ] WHA-18/17 nghiệm thu end-to-end: UI open orders/review/ký hủy đã có test fixture; còn digest Testnet create → partial/full fill nếu có thanh khoản → cancel, đối chiếu lệnh và locked/available sau xác nhận, cùng peer review.
- [ ] Tách rõ wallet balance, available, locked và settled balance.

Nghiệm thu: người dùng tạo và hủy limit order; số dư/locked amount khớp on-chain state.

Commit dự kiến: `feat(orders): add DeepBook limit order management`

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
