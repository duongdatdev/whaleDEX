# Lộ trình WhaleDEX

Lộ trình này sắp xếp công việc theo điều kiện nghiệm thu, không gán ngày hoàn thành. Mỗi giai đoạn chỉ đóng theo bằng chứng; trạng thái code, mock test và dữ liệu live được phân biệt. PRD chuẩn: [phạm vi và yêu cầu](prd.md). ADR được lưu tại [`docs/architecture/adr/`](../architecture/adr/).

## Giai đoạn 1 — Hoàn tất MVP Testnet (đang mở)

- Khóa phạm vi Sui Testnet/DeepBookV3 và xử lý khoảng trống network guard, wallet, market, order, tài sản, transaction/history theo từng FR trong PRD.
- Duy trì degraded-state cho database, unknown transaction có digest và portfolio total thiếu giá.
- Nghiệm thu ký market/limit order bằng ví thật, ghi digest, Explorer, kết quả chain và đối soát trước/sau; test từ chối ký, lỗi provider và khôi phục sau reload.
- Hoàn thành review bảo mật, accessibility, hiệu năng và tương thích; xác minh provider/quota/token funding.

**Gate:** toàn bộ tiêu chí MVP trong PRD đạt. Ghi nhận hiện tại chưa có giao dịch swap đã ký bằng ví thật, do đó MVP chưa Done.

## Giai đoạn 2 — Beta Testnet

- History/fills có cursor, provenance và freshness; đánh giá indexer và persistence trước khi dùng.
- Chart và phân tích portfolio chỉ dùng nguồn giá được gắn nhãn, tính rõ coverage; tổng thiếu giá luôn partial.
- Hoàn thiện monitoring, runbook, lỗi RPC/indexer và hỗ trợ recovery.

**Gate:** phụ thuộc xác minh nguồn, vận hành và tác động của lỗi indexer; không mở rộng bằng dữ liệu giả lập.

## Giai đoạn 3 — Quyết định mở rộng sản phẩm

Các hướng cần nghiên cứu và quyết định riêng, không phải cam kết roadmap đã cấp nguồn lực:

- Mainnet Sui: PRD/ADR, threat model, pháp lý, vận hành và release evidence riêng.
- Mạng khác hoặc bridge: nhu cầu người dùng, giao thức cụ thể, bảo mật và vận hành đa mạng.
- Sản phẩm tài chính khác như margin/perpetual, lending/yield: protocol, thanh khoản, rủi ro thanh lý và phê duyệt riêng.
- Công cụ học tập và phân tích nâng cao: nghiên cứu người dùng và tiêu chí đo lường trước khi ưu tiên.

Không có ngày phát hành hoặc mức độ ưu tiên được cam kết cho các hướng này.
