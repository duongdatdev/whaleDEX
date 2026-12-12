# Blockchain: Sui và DeepBookV3

## Deployment và identities

MVP chỉ giao dịch trên Sui Testnet. Client `createSuiClient` dùng shared network resolver, gRPC URL override và timeout. DeepBook SDK cung cấp coin types/pool IDs qua `testnetCoins` và `testnetPools`; web allowlist các cặp trong `deepbook.ts`, shared package định nghĩa enum market/symbol/decimals cho contract. Ticker là nhãn hiển thị, không phải identity; giao dịch xác nhận coin type và pool theo deployment SDK Testnet. API market catalog đọc pool params từ chain. Không có token/pool tự do trong flow MVP.

## Custody và signing

Ví Sui của người dùng giữ khóa, xác thực địa chỉ và ký transaction. Client dựng transaction bằng `@mysten/sui` + `@mysten/deepbook-v3`, mô phỏng trước khi hiển thị review. Không gửi private key đến API, không server-sign/relayer. DeepBook `BalanceManager` là shared object để giữ tài sản đặt lệnh; nạp/rút và order actions đều do owner ký. API kiểm tra package gốc/loại object/ownership khi phục vụ account reads.

## Định lượng, gas và quote

Coin amount được biểu diễn bằng integer `bigint` theo decimals: SUI/WAL 9, DBUSDC/DEEP/DBUSDT 6, DBTC 8 theo registry đang dùng. `parseUnits` chặn precision vượt decimals và giới hạn u64. Giá/quantity phải thỏa tick/lot/minimum size lấy từ pool; không làm tròn tùy tiện để âm thầm biến đổi ý định. `minimumOutput` dùng integer division và làm tròn xuống; một số lượng không thể biểu diễn hợp lệ sẽ bị từ chối. UI nên hiển thị lượng/rules trước ký.

Gas budget hiện khai báo `100_000_000` MIST (0,1 SUI) làm reserve/check, còn estimated gas được tính từ computation + storage - rebate của simulation, chặn giá trị âm về 0. Đây là budget/reserve của code, không phải lời hứa mọi giao dịch tiêu đúng 0,1 SUI. Swap quote có TTL 30 giây và gắn owner/market; preflight xác minh lại trạng thái, mô phỏng và balances trước signing.

## Transaction lifecycle và recovery

UI phân biệt chờ ký, submit và trạng thái chain; digest được tra bằng endpoint status và có link Explorer. `confirmed`/`failed` là trạng thái đọc được từ chain; `unknown` giữ nguyên bất định khi không thể xác nhận. Sau reload có thể tra digest được lưu trong transaction history client, nhưng chưa có guarantee khôi phục mọi pending transaction/session sau mọi lỗi trình duyệt hoặc RPC. Không tự resubmit giao dịch unknown để tránh duplicate action; tra digest và kiểm tra wallet/chain trước khi tiếp tục.

## Ranh giới và kiểm chứng

Sui/DeepBook là authoritative cho balances, orders, fills, custody và settlement. PostgreSQL, history reader và indexer là derived/supporting data. Khi indexer/DB lỗi, chức năng độc lập vẫn tiếp tục; chain-dependent action vẫn cần Sui RPC. Mainnet, EVM, bridge, AMM, margin, perpetual và custom Move package đều ngoài MVP. Automated fixtures chứng minh code paths theo fixture, không chứng minh thanh khoản, chữ ký hoặc deployment live. E2E với ví/token Testnet thật còn là nghiệm thu riêng theo roadmap.
