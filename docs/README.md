# Tra cứu tài liệu WhaleDEX

[Chạy dự án](../README.md) · [Thiết lập môi trường](operations/local-development.md) · [Xử lý sự cố](operations/troubleshooting.md)

## Sản phẩm và phạm vi

| Câu hỏi                             | Nguồn nên đọc                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| WhaleDEX phục vụ ai?                | [Định vị sản phẩm](../PRODUCT.md) và [tầm nhìn dài hạn](product/vision.md)                           |
| Điều gì phải có trong bản đầu tiên? | [Phạm vi MVP](product/mvp-scope.md) và [PRD theo mã yêu cầu](product/prd.md)                         |
| Tính năng nào đã được kiểm chứng?   | [Ma trận truy xuất](testing/traceability.md) và [hồ sơ Sui Testnet](testing/testnet-verification.md) |
| Điều gì được ưu tiên tiếp theo?     | [Lộ trình theo điều kiện nghiệm thu](product/roadmap.md)                                             |

## Hướng dẫn theo thao tác

- **Bắt đầu** · [Ví và mạng](features/wallet.md) → [Đổi token](features/swap.md) → [Kiểm tra giao dịch](features/transactions.md).
- **Giao dịch Spot** · [Thị trường và sổ lệnh](features/markets.md) → [Tài khoản DeepBook](engineering/balance-manager.md) → [Đặt và hủy lệnh](features/trading.md).
- **Theo dõi** · [Tài sản và PnL](features/portfolio.md), [cảnh báo giá](features/alerts.md), [tài khoản phụ](features/subaccounts.md).
- **Phân hệ mở rộng** · [Dự đoán](features/predictions.md), [Earn](features/earn.md), [Staking](features/staking.md), [giới thiệu, điểm và xếp hạng](features/community.md).
- **Hỗ trợ** · [Trợ giúp, Explorer, thông báo và quản trị](features/support.md).

## Kỹ thuật và kiểm chứng

| Khi cần                      | Đọc theo thứ tự                                                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hiểu ranh giới hệ thống      | [Tổng quan kiến trúc](architecture/overview.md) → [Luồng dữ liệu](architecture/data-flow.md) → [ADR hiện hành](architecture/adr/0003-sui-deepbook-mvp.md) |
| Thay đổi giao diện           | [Thiết kế](../DESIGN.md) → [Frontend và điều hướng](engineering/frontend.md)                                                                              |
| Thay đổi dịch vụ             | [Backend](engineering/backend.md) → [API](engineering/api.md) → [PostgreSQL](engineering/database.md)                                                     |
| Đối chiếu trạng thái tài sản | [Sui và DeepBookV3](engineering/blockchain.md) → [BalanceManager](engineering/balance-manager.md)                                                         |
| Chạy kiểm thử                | [Chiến lược kiểm thử](testing/strategy.md) → [Ma trận yêu cầu](testing/traceability.md) → [Kết quả Testnet](testing/testnet-verification.md)              |
| Học phân tích yêu cầu        | [Chương 3](learning/README.md) → [Bài thực hành](learning/practical-lab.md) → [Bản lưu](archive/README.md)                                                |

## Tra đường dẫn cũ

Tất cả đường dẫn dưới đây tính từ `docs/`. Hai liên kết PRD và roadmap cũ dẫn tới bản hiện hành. Khi nội dung thay đổi, chỉ sửa bản đích.

| Đường dẫn cũ                             | Vị trí hiện hành                                                    |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `prd-whaledex.md`                        | [product/prd.md](product/prd.md)                                    |
| `DOCS.md`                                | [product/roadmap.md](product/roadmap.md)                            |
| `adr/0001-sui-deepbook.md`               | [Sui ban đầu](architecture/adr/0001-sui-deepbook.md), đã thay thế   |
| `adr/0002-evm-multichain.md`             | [EVM đa mạng](architecture/adr/0002-evm-multichain.md), đã thay thế |
| `adr/0003-sui-deepbook-mvp.md`           | [Quyết định Sui Testnet](architecture/adr/0003-sui-deepbook-mvp.md) |
| `balance-manager-contract.md`            | [engineering/balance-manager.md](engineering/balance-manager.md)    |
| `runbooks/application-services-local.md` | [operations/local-development.md](operations/local-development.md)  |
| `testnet-verification.md`                | [testing/testnet-verification.md](testing/testnet-verification.md)  |
| `chapter-3/README.md`                    | [learning/README.md](learning/README.md)                            |
| `chapter-3/practical-lab.md`             | [learning/practical-lab.md](learning/practical-lab.md)              |
| `chapter-3/traceability-matrix.md`       | [testing/traceability.md](testing/traceability.md)                  |
| `chapter-3/whaledex-mvp-prd.md`          | [archive/chapter-3-mvp-prd.md](archive/chapter-3-mvp-prd.md)        |
