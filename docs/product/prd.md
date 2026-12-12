# Đặc tả sản phẩm WhaleDEX

Đây là bản đặc tả chuẩn về phạm vi và tiêu chí nghiệm thu. Xem [tầm nhìn](vision.md), [phạm vi MVP](mvp-scope.md) và [lộ trình](roadmap.md) để biết định hướng dài hạn và thứ tự thực hiện.

**Trạng thái:** MVP Sui Testnet đang phát triển; chưa đạt cổng phát hành. Tài liệu không chứng minh tính năng đã triển khai. Nguồn bằng chứng hiện trạng là mã nguồn, test và [ghi nhận kiểm chứng Testnet](../testing/testnet-verification.md).

## Sản phẩm và người dùng

WhaleDEX là nền tảng tài chính Web3 lấy sàn giao dịch phi tập trung (DEX) làm cốt lõi. Nền tảng hướng tới người mới cần hiểu từng bước giao dịch và người dùng chuyên sâu cần dữ liệu thị trường, công cụ lệnh và trạng thái giao dịch rõ ràng. Đây là định hướng sản phẩm, chưa phải kết quả nghiên cứu người dùng.

MVP giới hạn ở giao dịch spot không lưu ký trên Sui Testnet qua DeepBookV3. Người dùng kết nối ví Sui và tự xem xét, ký mọi giao dịch ảnh hưởng tài sản. Sui/DeepBook là nguồn sự thật về số dư, lệnh, khớp lệnh và settlement. API, database, indexer và dữ liệu danh mục chỉ là read model dẫn xuất.

## Mục tiêu và ngoài phạm vi

- G-01: Hoàn thành hành trình kết nối ví, xem market, review, ký và xác nhận lệnh spot trên Testnet.
- G-02: Hỗ trợ limit order, open orders và cancel trên DeepBookV3.
- G-03: Luôn nhận biết Testnet, độ mới dữ liệu và trạng thái submitted khác confirmed; không biến dữ liệu thiếu thành số liệu có vẻ chính xác.
- G-04: Duy trì non-custodial; không nhận private key/seed phrase và backend không ký thay.
- G-05: Hoàn tất kiểm thử, vận hành và bằng chứng để xem xét beta Testnet; mainnet cần quyết định riêng.

MVP không bao gồm Sui Mainnet, EVM/multi-chain, bridge, margin, perpetual, prediction market, farming, NFT, fiat on-ramp, token WhaleDEX, pool tùy ý hay matching engine/Move trading package riêng. Các ý tưởng nền tảng rộng hơn được ghi trong [lộ trình](roadmap.md), chưa được phê duyệt triển khai.

## Phạm vi MVP

- Chỉ Sui Testnet và market/pool/coin được xác minh bằng network, package/object ID và coin type.
- Kết nối/ngắt ví Sui; hiển thị wallet balance theo decimals và phân biệt với tài khoản giao dịch BalanceManager.
- Hiển thị market, order book, bid/ask, freshness và trạng thái loading, empty, stale, error.
- Tạo market/limit/post-only order tùy khả năng protocol; kiểm tra amount, price, tick/lot, balance, gas, phí và freshness trước review/ký.
- Theo dõi lệnh mở, khớp một phần, hủy, deposit/withdraw BalanceManager khi cần, digest và Explorer.
- Portfolio và hoạt động chỉ hiển thị nguồn/độ phủ có thể xác minh. Thiếu giá thì tổng định giá phải ghi là chưa đầy đủ, không suy ra giá hay tổng đầy đủ.
- Khi database/read model suy giảm, báo rõ chức năng phụ thuộc bị tạm dừng; thao tác trực tiếp Sui vẫn tiếp tục nếu RPC và ví còn dùng được.
- Giao dịch chưa rõ kết quả phải giữ digest/trạng thái unknown, không tự gửi lại; người dùng có thể tra cứu tiếp và ứng dụng cảnh báo trước khi tạo giao dịch có thể trùng.

## Functional requirements

Mọi ID bên dưới được giữ ổn định để trace. "Beta" là tiêu chí phát hành, không khẳng định đã triển khai.

| ID            | Yêu cầu và tiêu chí chấp nhận                                                                                                                            | Mốc         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| FR-NETWORK-01 | Chỉ Testnet được phép ký; sai network chặn ký và hướng dẫn khắc phục.                                                                                    | MVP         |
| FR-WALLET-01  | Kết nối/ngắt ví ngoài; không nhận hoặc lưu khóa bí mật.                                                                                                  | MVP         |
| FR-WALLET-02  | Đổi account/network vô hiệu dữ liệu dẫn xuất cũ nhưng giữ watcher/digest đã gửi theo đúng network gốc.                                                   | MVP         |
| FR-MARKET-01  | Chỉ market/coin đã xác minh; coin type, pool/package/object ID khớp registry.                                                                            | MVP         |
| FR-BALANCE-01 | Đọc đúng decimals; tách wallet balance khỏi available/locked/settled của trading account.                                                                | MVP         |
| FR-BOOK-01    | Hiển thị order book, best bid/ask và freshness; empty/stale/error riêng biệt, không bịa số.                                                              | MVP         |
| FR-ORDER-01   | Chặn side/type/amount/price/tick/lot/balance/gas không hợp lệ trước khi dựng giao dịch.                                                                  | MVP         |
| FR-ORDER-02   | Market order có quote/preflight và giới hạn thực thi; ngữ cảnh hoặc quote stale phải vô hiệu ký.                                                         | MVP         |
| FR-ORDER-03   | Review limit/post-only nêu giá, quantity, time-in-force khả dụng và phí.                                                                                 | MVP         |
| FR-ORDER-04   | Open orders, partial fills và cancel khớp trạng thái on-chain.                                                                                           | MVP         |
| FR-ASSET-01   | Khi dùng BalanceManager, deposit/withdraw review đúng coin/amount/destination và cần chữ ký owner; đối soát kết quả on-chain.                            | MVP nếu cần |
| FR-TX-01      | Phân biệt awaiting-signature, submitted, confirmed, failed, rejected, unknown; unknown giữ digest, không retry mù và có thể tiếp tục tra cứu.            | MVP         |
| FR-TX-02      | Khôi phục digest watcher sau reload và dùng Explorer đúng network gốc.                                                                                   | MVP         |
| FR-HISTORY-01 | History/fills có cursor, nguồn và freshness; indexer chỉ là dẫn xuất, outage không chặn thao tác protocol trực tiếp.                                     | Beta        |
| FR-PRICE-01   | Giá thực thi lấy từ DeepBook; giá tham chiếu (nếu có) gắn nhãn riêng. Thiếu giá làm tổng portfolio partial/unavailable, không được hiện như tổng đầy đủ. | Beta        |

## Yêu cầu phi chức năng

| ID            | Tiêu chí chấp nhận                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| NFR-SEC-01    | Review API, logs, storage xác nhận không nhận/lưu/log seed phrase, private key hoặc signing secret.                  |
| NFR-SEC-02    | Allowlist network/package/object/pool/coin có negative tests cho giá trị sai.                                        |
| NFR-DATA-01   | Amount dùng bigint/integer string; test decimals, rounding, tick/lot boundaries.                                     |
| NFR-REL-01    | Read retry có giới hạn; test race và đảm bảo không retry transaction ghi khi chưa biết lần gửi trước được nhận chưa. |
| NFR-A11Y-01   | Luồng giao dịch dùng được bằng bàn phím, có focus, label và live status.                                             |
| NFR-OBS-01    | Error code ổn định, request ID, log redacted và chẩn đoán RPC/network.                                               |
| NFR-PERF-01   | Đo p50/p95 refresh market và transaction preflight trước khi chốt SLA.                                               |
| NFR-COMPAT-01 | Có ma trận browser, ví Sui và RPC/gRPC với bằng chứng trước release.                                                 |

## Dependency và cổng phát hành

| ID     | Điều kiện đóng                                                                                                             |
| ------ | -------------------------------------------------------------------------------------------------------------------------- |
| DEP-01 | Smoke test provider, quota và failure policy được ghi nhận; fallback độc lập chỉ được tuyên bố khi xác minh provider thật. |
| DEP-02 | Đối chiếu deployment, pool, coin type và decimals từ nguồn chính thức; giao dịch thử có chữ ký.                            |
| DEP-03 | Onboarding faucet/token Testnet tái lập được, không yêu cầu mua token.                                                     |
| DEP-04 | Kiểm tra ví mục tiêu, đổi account/network và trường hợp từ chối.                                                           |
| DEP-05 | Test biên và UX review cho price limit, gas reserve, freshness.                                                            |
| DEP-06 | Chọn direct reads hay indexer trước khi thêm DB cho chart/history.                                                         |

MVP chưa Done cho tới khi lệnh market và limit được ký, xác nhận và đối chiếu kết quả on-chain bằng ví Testnet thật; có digest/Explorer và số dư/kết quả trước-sau; rejection, thiếu balance/gas, stale data, RPC failure, unknown/reload recovery đã kiểm thử; không còn lỗi nghiêm trọng luồng tài sản; CI release checks đạt; peer review và ma trận tương thích được ghi nhận. Quote simulation, fixture/mock và cấu hình không thay thế bằng chứng giao dịch thật. Hiện [WHA-10](../testing/testnet-verification.md) còn In Progress; chưa có digest giao dịch tài sản thật được ghi nhận. Không gán ngày hoàn thành dự kiến khi chưa có bằng chứng.

Sui Mainnet cần PRD/ADR, threat model, vận hành, pháp lý và release evidence riêng. Quyết định hiện hành được quản lý dưới [`docs/architecture/adr/`](../architecture/adr/).
