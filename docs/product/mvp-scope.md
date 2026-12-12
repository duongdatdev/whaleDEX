# Phạm vi MVP WhaleDEX

## Kết quả cần đạt

Một người dùng có thể kết nối ví Sui Testnet, xác minh market DeepBookV3, xem dữ liệu có trạng thái freshness, chuẩn bị và review lệnh spot, tự ký, theo dõi digest tới kết quả on-chain, rồi đối chiếu số dư/lệnh. MVP chỉ được xem hoàn tất sau release gate trong [PRD](prd.md); triển khai code hoặc test mock chưa đủ.

## Trong phạm vi

- Sui Testnet duy nhất; DeepBookV3 là order book, matching và settlement layer.
- Ví Sui ngoài WhaleDEX; connect/disconnect, network/account context.
- Market allowlist, coin identity, balances, order book và price/quote từ nguồn đã xác minh.
- Market order có giới hạn thực thi; limit và post-only khi protocol/SDK hỗ trợ; open orders, partial fills, cancel.
- BalanceManager và deposit/withdraw nếu cần cho luồng DeepBook; review và owner signature.
- Digest/Explorer, transaction history cục bộ/chain phù hợp và phục hồi trạng thái sau reload.
- UI Vietnamese-first; trình bày rõ Testnet, trạng thái dữ liệu và ranh giới wallet/trading account.

## Không thuộc MVP

Sui Mainnet, EVM/multi-chain, bridge, margin, perpetual, prediction market, farming, NFT, fiat, token WhaleDEX, pool tùy ý, AMM hoặc matching engine riêng. History/indexer/chart nâng cao chỉ vào beta khi có nguồn, cursor, freshness và fallback được nghiệm thu.

## Điều kiện chất lượng

- Khi database unavailable/degraded, hiển thị banner nêu chính xác tính năng phụ thuộc storage bị dừng; giao dịch Sui vẫn tiếp tục nếu chain và ví hoạt động.
- Khi thiếu giá cho một hoặc nhiều tài sản, tổng portfolio phải được đánh dấu partial hoặc unavailable và nêu độ phủ; không trình bày như tổng đầy đủ.
- Khi transaction unknown, giữ digest, cảnh báo không gửi lại và cho phép kiểm tra tiếp; không giả định failed hoặc confirmed.
- Không suy diễn trạng thái thị trường, balance hoặc thành công từ fixture, quote simulation hay dữ liệu cache cũ.

## Nghiệm thu

Toàn bộ functional/non-functional requirements trong [PRD](prd.md) cần bằng chứng đúng loại: source/test cho hành vi xác định; giao dịch đã ký cùng digest và kết quả on-chain cho luồng tài sản; review thực tế cho accessibility/tương thích. Bằng chứng live không được thay bằng mock. Trạng thái hiện tại và khoảng trống được theo dõi tại [ghi nhận Testnet](../testing/testnet-verification.md).
