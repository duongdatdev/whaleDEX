# Lộ trình sản phẩm WhaleDEX

Lộ trình này xếp công việc theo điều kiện nghiệm thu, không tự đặt ngày hoàn thành. Mỗi giai đoạn chỉ được khép lại khi có bằng chứng phù hợp. Mã nguồn, test giả lập và dữ liệu đọc trực tiếp trên mạng thật được phân biệt rõ. Đặc tả chuẩn: [PRD](prd.md). Quyết định kiến trúc nằm tại [`docs/architecture/adr/`](../architecture/adr/).

## Giai đoạn 1 — Hoàn tất MVP spot Testnet (đang mở)

- Giữ phạm vi Sui Testnet/DeepBookV3 và xử lý các khoảng trống về kiểm tra mạng, ví, thị trường, lệnh, tài sản, giao dịch và lịch sử theo từng FR trong PRD.
- Khi database/read model lỗi, thông báo chức năng nào tạm ngừng. Với giao dịch chưa rõ kết quả, giữ mã giao dịch và không tự gửi lại. Khi danh mục thiếu giá, không trình bày tổng như đã đầy đủ.
- Dùng ví thật để ký lệnh thị trường và lệnh giới hạn. Lưu mã giao dịch, liên kết Explorer, kết quả trên chuỗi và số dư trước/sau. Kiểm tra cả từ chối ký, lỗi nhà cung cấp dữ liệu và phục hồi sau khi tải lại trang.
- Hoàn tất đánh giá bảo mật, khả năng tiếp cận, hiệu năng và tương thích. Xác nhận nhà cung cấp RPC, hạn mức và nguồn token thử nghiệm.

**Bằng chứng hiện có:** mã nguồn và test dùng dữ liệu giả lập cho kết nối ví, đọc thị trường, báo giá, xem lại lệnh, giao dịch thị trường/giới hạn, BalanceManager, lệnh còn mở/hủy và theo dõi mã giao dịch. Đã có lượt đọc metadata, pool và báo giá trên Testnet tại các thời điểm ghi trong [ghi nhận kiểm chứng](../testing/testnet-verification.md). Các bằng chứng này chỉ xác nhận từng phần riêng lẻ. Chúng chưa chứng minh có giao dịch được ký thật.

**Còn thiếu:** kiểm tra sai mạng qua ví thật. Cần ký và xác nhận lệnh giao ngay thị trường lẫn lệnh giới hạn, lưu mã giao dịch rồi đối chiếu số dư và trạng thái lệnh trước/sau. Cũng cần cấp token thử nghiệm, đánh giá mã nguồn, kiểm tra khả năng tiếp cận, tương thích ví/trình duyệt và vận hành nhà cung cấp dữ liệu. Chi tiết theo từng yêu cầu có trong [ma trận truy xuất](../testing/traceability.md).

**Điều kiện đạt:** hoàn thành mọi tiêu chí MVP trong PRD. Hồ sơ hiện chưa có mã giao dịch đổi token được ký bằng ví thật nên MVP chưa hoàn tất.

## Giai đoạn 2 — Beta Testnet

- Lịch sử và giao dịch khớp có phân trang, nguồn và thời điểm cập nhật rõ ràng. Đánh giá bộ lập chỉ mục và lưu trữ trước khi dùng.
- Biểu đồ và phân tích danh mục chỉ dùng nguồn giá có nhãn. Nêu rõ phần tài sản đã định giá, phần chưa có giá và không cộng thành tổng đầy đủ.
- Hoàn thiện theo dõi lỗi, hướng dẫn vận hành, lỗi RPC/bộ lập chỉ mục và cách khôi phục.

**Điều kiện đạt:** xác minh nguồn dữ liệu, vận hành và ảnh hưởng khi bộ lập chỉ mục lỗi. Không dùng số liệu giả lập thay cho dữ liệu người dùng.

## Giai đoạn 3 — Hoàn thiện các sản phẩm Web3 sau MVP

Các sản phẩm dưới đây được ưu tiên đánh giá sau khi MVP giao dịch giao ngay qua cổng Testnet. Mã nguồn, trang hoặc bản demo hiện có chỉ cho thấy đã bắt đầu xây dựng. Mỗi sản phẩm cần qua điều kiện riêng trước khi được xem là tính năng phát hành được. Chưa cam kết ngày phát hành.

| Sản phẩm    | Phần đã xây dựng                                                                                          | Bằng chứng hiện có                                                                                                                                                                                                                                                                                       | Còn thiếu trước khi phát hành                                                                                                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Predict     | Có trang thị trường/dự đoán, tài khoản và luồng lệnh trên DeepBook Predict Testnet.                       | [Tài liệu Predict](../features/predictions.md), [thành phần giao diện](../../apps/web/src/components/predict-live.tsx) và [test](../../apps/web/src/components/predict-live.test.tsx). Các test giả lập ví và phản hồi mạng.                                                                             | Dùng ví thật để ký lệnh, nạp/rút, xác nhận kết quả và khôi phục mã giao dịch. Đánh giá rủi ro thị trường dự đoán, điều kiện sai mạng và cách thanh toán trước khi phát hành.                        |
| Earn        | Có giao diện tích hợp DeepBook Margin Testnet cùng một bản demo tách biệt.                                | [Tài liệu Earn](../features/earn.md), [giao diện thật](../../apps/web/src/components/earn-live.tsx), [test tính toán](../../apps/web/src/lib/earn-live.test.ts) và [test demo](../../apps/web/src/components/earn-demo.test.tsx).                                                                        | Cần bằng chứng ví thật cho việc cấp/rút thanh khoản, vay/hoàn trả và trạng thái vị thế sau xác nhận. Đánh giá lãi suất, ký quỹ, thanh lý, vận hành và giới hạn sản phẩm.                            |
| Staking     | Có giao diện đọc validator và vị thế ủy quyền trên Testnet, luồng stake/unstake qua ví và bản demo riêng. | [Tài liệu Staking](../features/staking.md), [giao diện](../../apps/web/src/components/staking-panel.tsx), [test](../../apps/web/src/components/staking-panel.test.tsx) và [demo](../../apps/web/src/components/staking-demo.tsx). Test không phải chữ ký thật.                                           | Cần mã giao dịch stake/unstake thật, kết quả đã xác nhận, thời gian mở khóa và đối chiếu vị thế trên Testnet.                                                                                       |
| Referrals   | Có giao diện liên kết mã với ví cùng API, còn bản demo giới thiệu tách riêng.                             | [Tài liệu Cộng đồng](../features/community.md), [giao diện](../../apps/web/src/components/wallet-referrals.tsx), [test giao diện](../../apps/web/src/components/spot-referral.test.tsx) và [test API](../../apps/api/src/wallet-referrals.test.ts).                                                      | Cần xác minh quy trình tạo/nhận mã với ví thật nếu thao tác yêu cầu giao dịch. Chốt quy tắc chống lạm dụng, quyền riêng tư và điều khoản khuyến khích. Không hứa thưởng khi cơ chế chưa được duyệt. |
| Leaderboard | Có giao diện bảng xếp hạng hoạt động lấy dữ liệu qua API và có bản demo riêng.                            | [Tài liệu Cộng đồng](../features/community.md), [giao diện](../../apps/web/src/components/activity-leaderboard.tsx), [API](../../apps/api/src/activity-leaderboard.ts) và [test API](../../apps/api/src/activity-leaderboard.test.ts). Test kiểm tra dữ liệu mẫu/đầu vào giới hạn và lỗi bộ lập chỉ mục. | Kiểm chứng độ đầy đủ, nguồn và thời điểm dữ liệu, cách xử lý khi nguồn lỗi và biện pháp chống thao túng. Xếp hạng không đồng nghĩa có tài sản hay phần thưởng.                                      |

Sau khi MVP được nghiệm thu, nhóm sẽ xếp thứ tự phát hành các sản phẩm này dựa trên độ sẵn sàng và rủi ro. Có mã nguồn hoặc đường dẫn không có nghĩa sản phẩm đã ra mắt.

Các bản demo tách biệt có trong [Earn](../../apps/web/src/components/earn-demo.tsx), [Staking](../../apps/web/src/components/staking-demo.tsx), [Referrals](../../apps/web/src/components/referrals-demo.tsx) và [Leaderboard](../../apps/web/src/components/leaderboard-demo.tsx). Kết quả của chúng không được tính là hoạt động, số dư, giao dịch hoặc phần thưởng trên Testnet.

## Giai đoạn 4 — Các hướng chưa được phê duyệt

Sui Mainnet, EVM hoặc mạng khác, cầu nối tài sản, perpetual ngoài phần tích hợp Earn hiện có, farming, NFT và các sản phẩm tài chính mới chưa được phê duyệt. Mỗi hướng cần nghiên cứu nhu cầu, quyết định sản phẩm/kiến trúc, đánh giá bảo mật/pháp lý/vận hành và cổng phát hành riêng.

Không có ngày phát hành được cam kết cho giai đoạn sau MVP.
