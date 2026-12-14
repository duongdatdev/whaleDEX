# Bài thực hành 3 · Từ báo giá đến giao dịch có thể kiểm chứng

Mục tiêu là giải thích khi nào WhaleDEX nên cho ký và khi nào cần kiểm tra lại một giao dịch. Bài tập dùng test cục bộ với ví giả lập. Không cần token, khóa ví hay RPC công khai.

## 1. Chạy thử và thu thập bằng chứng

Cài phụ thuộc theo [hướng dẫn cục bộ](../operations/local-development.md). Từ gốc repo chạy:

```sh
pnpm --filter @whaledex/shared build
pnpm --filter @whaledex/web exec vitest run src/components/trade-desk.test.tsx src/components/limit-orders.test.tsx
```

Đối chiếu [test giao dịch](../../apps/web/src/components/trade-desk.test.tsx) và [test lệnh giới hạn](../../apps/web/src/components/limit-orders.test.tsx) với [luồng giao dịch](../features/transactions.md). Ghi commit, lệnh, kết quả, tên test, nguồn dữ liệu và phần còn thiếu. Ví dụ, test `keeps an unknown send result and digest without resubmitting` kiểm tra việc giữ mã giao dịch, chưa chứng minh giao dịch đó đã thành công.

## 2. Từ quan sát tới giả thuyết

Dữ liệu dưới đây là tình huống giả định trong lớp.

| Mã     | Quan sát giả định                                           |
| ------ | ----------------------------------------------------------- |
| OBS-01 | 3 trong 5 người nhầm số dư ví với số dư tài khoản giao dịch |
| OBS-02 | 4 trong 5 người tìm tên mạng trước khi ký                   |
| OBS-03 | 2 người hiểu “đã gửi” là “thành công”                       |
| OBS-04 | 4 người muốn biết mức giá bất lợi nhất có thể chấp nhận     |
| OBS-05 | 1 người dùng chuyên sâu đề nghị giao dịch ký quỹ            |

Giữ mã quan sát khi viết một giả thuyết, một cách giải thích khác và ba câu hỏi phỏng vấn trung lập. Đối chiếu OBS-05 với [phạm vi MVP](../product/mvp-scope.md). Giải thích vì sao một ý kiến trong lớp chưa đủ để thay đổi lộ trình.

## 3. Viết tiêu chí nghiệm thu

Thay câu “AI luôn tìm giá tốt nhất ngay lập tức” bằng yêu cầu có thể kiểm tra cho FR-BOOK-01 và FR-ORDER-02. Xác định đúng thị trường, chiều, số lượng, giới hạn giá, phí, nguồn và độ mới. Phân biệt giới hạn giá của lệnh thị trường với lượng nhận tối thiểu của Swap.

Viết 12 kịch bản theo mẫu **điều kiện → hành động → kết quả**. Mỗi dòng bên dưới chứa hai trường hợp cần tách riêng.

| Điều kiện                              | Kết quả cần đối chiếu                                    |
| -------------------------------------- | -------------------------------------------------------- |
| Đúng mạng / sai mạng                   | Cho tiếp tục xem lại / chặn ký                           |
| Giá còn hạn / hết hạn                  | Giữ đúng dữ liệu đã duyệt / yêu cầu báo giá mới          |
| Đổi tài khoản / đổi lượng              | Hủy kết quả cũ trong cả hai trường hợp                   |
| Thiếu gas / thiếu số dư giao dịch      | Nêu rõ tài sản và nơi thiếu, không ký                    |
| Từ chối ký / đã gửi nhưng mất phản hồi | Phân biệt từ chối với kết quả chưa rõ, giữ digest nếu có |
| Đặt lệnh thành công / khớp một phần    | Kiểm tra mã lệnh / đối chiếu lượng khớp và lượng còn lại |

## 4. Bàn giao

Nộp bảng bằng chứng, giả thuyết, yêu cầu sửa, 12 kịch bản và trích đoạn [ma trận truy xuất](../testing/traceability.md). Nêu tác động nếu cho phép tiếp tục khi kết quả chưa rõ, gồm cảnh báo gửi trùng, cách lưu lịch sử và cách kiểm tra lại. Ghi rõ kịch bản nào còn thiếu test hoặc cần xác minh Testnet.

Thang điểm gợi ý gồm bằng chứng 20%, chất lượng yêu cầu 20%, kịch bản 20%, truy xuất 15%, phân tích thay đổi 15% và sử dụng AI có trách nhiệm 10%. Mốc đạt là 70% với điểm bằng chứng và chất lượng yêu cầu đều lớn hơn 0.
