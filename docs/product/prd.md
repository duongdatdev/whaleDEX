# Đặc tả sản phẩm WhaleDEX

Đây là bản đặc tả chuẩn về phạm vi và tiêu chí nghiệm thu. Xem [tầm nhìn](vision.md), [phạm vi MVP](mvp-scope.md) và [lộ trình](roadmap.md) để biết định hướng dài hạn và thứ tự thực hiện.

**Trạng thái:** MVP Sui Testnet đang phát triển và chưa đạt cổng phát hành. Tài liệu không chứng minh tính năng đã triển khai. Nguồn bằng chứng hiện trạng là mã nguồn, test và [ghi nhận kiểm chứng Testnet](../testing/testnet-verification.md).

## Sản phẩm, người dùng và hành trình

WhaleDEX là nền tảng tài chính Web3 lấy sàn giao dịch phi tập trung (DEX) làm cốt lõi. Nền tảng hướng tới người mới cần hiểu từng bước giao dịch và người dùng chuyên sâu cần dữ liệu thị trường, công cụ lệnh cùng trạng thái giao dịch rõ ràng. Đây là định hướng sản phẩm, chưa phải kết quả nghiên cứu người dùng.

- **Người mới:** nhận biết Testnet trước khi kết nối, rồi chọn thị trường và tài sản đã xác minh. Nhập lượng giao dịch, xem giá ước tính, phí, giới hạn và số dư dùng làm phí mạng. Đọc phần giải thích trước khi ký, rồi theo dõi mã giao dịch và kết quả trên chuỗi. Nếu thiếu giá hoặc kết quả chưa rõ, giao diện phải nêu phần chưa xác định.
- **Người giao dịch chuyên sâu:** kiểm tra sổ lệnh và thời điểm cập nhật, chọn lệnh thị trường có giới hạn giá hoặc lệnh giới hạn/chỉ tạo thanh khoản. Xem bước giá, khối lượng, phí và số dư tài khoản giao dịch trước khi ký. Sau đó theo dõi lệnh còn mở, phần đã khớp, việc hủy và lịch sử cùng nguồn dữ liệu. Dữ liệu mô phỏng phải có nhãn riêng.

Đây là hai hành trình mục tiêu để thiết kế và kiểm chứng, chưa phải kết quả quan sát hay nghiệm thu với người dùng thật. Phần mô tả chi tiết nằm trong [tầm nhìn sản phẩm](vision.md).

MVP giới hạn ở giao dịch giao ngay không lưu ký trên Sui Testnet qua DeepBookV3. Người dùng kết nối ví Sui và tự xem xét, ký mọi giao dịch ảnh hưởng đến tài sản. Sui/DeepBook là nguồn sự thật về số dư, lệnh, khớp lệnh và quyết toán. API, cơ sở dữ liệu, bộ lập chỉ mục và dữ liệu danh mục chỉ là bản đọc được tổng hợp từ nguồn khác.

## Mục tiêu và ngoài phạm vi

- G-01: Hoàn thành hành trình kết nối ví, xem thị trường, xem lại lệnh, ký và xác nhận lệnh giao ngay trên Testnet.
- G-02: Hỗ trợ lệnh giới hạn, lệnh còn mở và hủy lệnh trên DeepBookV3.
- G-03: Luôn nêu rõ đang dùng Testnet, thời điểm dữ liệu được cập nhật và trạng thái đã gửi khác với đã xác nhận. Không làm dữ liệu thiếu trông như một con số chính xác.
- G-04: Người dùng giữ tài sản và quyền ký. WhaleDEX không nhận khóa riêng/từ khôi phục và máy chủ không ký thay.
- G-05: Hoàn tất kiểm thử, vận hành và bằng chứng để xem xét beta Testnet. Mainnet cần quyết định riêng.

MVP giao dịch giao ngay không bao gồm Predict, Earn, Staking, Referrals hoặc Leaderboard. Đây là các nhánh sau MVP có một phần mã nguồn, trang hoặc bản demo nhưng chưa qua nghiệm thu sản phẩm. Xem [lộ trình và điều kiện phát hành từng nhánh](roadmap.md), cùng [tài liệu tính năng](../features/predictions.md). Sui Mainnet, EVM/nhiều mạng, cầu nối tài sản, sản phẩm đòn bẩy ngoài phần tích hợp Earn hiện có, farming, NFT, nạp tiền pháp định, token WhaleDEX, thị trường tùy ý hoặc bộ khớp lệnh riêng chưa được phê duyệt.

## Phạm vi MVP

- Chỉ dùng Sui Testnet và thị trường, pool, tài sản đã xác minh bằng mạng, mã đối tượng/gói và loại tài sản.
- Kết nối hoặc ngắt ví Sui. Hiển thị số dư theo đúng số lẻ của tài sản và phân biệt với tài khoản BalanceManager.
- Hiển thị thị trường, sổ lệnh, giá mua/bán tốt nhất, thời điểm cập nhật và trạng thái đang tải, trống, cũ hoặc lỗi.
- Hỗ trợ Swap đổi trực tiếp từ ví bằng báo giá, lượng nhận tối thiểu sau trượt giá, phí mạng và bước xem lại trước khi ký. Đây là luồng riêng, không dùng lệnh Market/Limit qua BalanceManager.
- Tạo lệnh thị trường, lệnh giới hạn hoặc lệnh chỉ tạo thanh khoản nếu giao thức hỗ trợ. Trước khi dựng giao dịch, kiểm tra lượng, giá, bước giá/khối lượng, số dư, phí mạng và độ mới của báo giá.
- Theo dõi lệnh còn mở, phần khớp, thao tác hủy, nạp/rút qua BalanceManager khi cần, mã giao dịch và liên kết Explorer.
- Danh mục và hoạt động nêu rõ nguồn cùng độ phủ. Nếu thiếu giá, tổng định giá phải được đánh dấu là chưa đầy đủ. Không tự suy ra giá hoặc tổng số còn thiếu.
- Khi cơ sở dữ liệu hoặc dịch vụ đọc dữ liệu gặp sự cố, báo rõ chức năng phụ thuộc nào tạm dừng. Giao dịch trực tiếp trên Sui vẫn dùng được nếu ví và RPC còn hoạt động.
- Với giao dịch chưa rõ kết quả, giữ mã giao dịch trong lịch sử qua khi tải lại trang/đổi ví và trạng thái chưa xác định. Không tự gửi lại. Cho phép người dùng kiểm tra tiếp hoặc làm việc khác sau khi được cảnh báo. Trước khi tạo lại thao tác có thể trùng, yêu cầu họ kiểm tra và xác nhận rõ.

## Functional requirements

Mọi ID bên dưới được giữ ổn định để trace. "Beta" là tiêu chí phát hành, không khẳng định đã triển khai.

| ID            | Yêu cầu và tiêu chí chấp nhận                                                                                                                                             | Mốc         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| FR-NETWORK-01 | Chỉ được ký trên Testnet. Nếu ví đang ở mạng khác, chặn ký và hướng dẫn cách khắc phục.                                                                                   | MVP         |
| FR-WALLET-01  | Kết nối hoặc ngắt ví bên ngoài WhaleDEX. Không nhận hoặc lưu khóa bí mật.                                                                                                 | MVP         |
| FR-WALLET-02  | Khi đổi tài khoản hoặc mạng, xóa dữ liệu cũ gắn với tài khoản trước nhưng vẫn theo dõi mã giao dịch đã gửi ở mạng ban đầu.                                                | MVP         |
| FR-MARKET-01  | Chỉ hiển thị thị trường và tài sản đã xác minh. Loại tài sản, pool, mã gói/đối tượng phải khớp danh sách được duyệt.                                                      | MVP         |
| FR-BALANCE-01 | Đọc số dư đúng số lẻ của từng tài sản. Phân biệt số dư ví với số dư khả dụng, đang khóa và đã quyết toán trong tài khoản giao dịch.                                       | MVP         |
| FR-BOOK-01    | Hiển thị sổ lệnh, giá mua/bán tốt nhất và thời điểm cập nhật. Trạng thái trống, dữ liệu cũ và lỗi phải tách biệt, không được tự điền số.                                  | MVP         |
| FR-ORDER-01   | Trước khi dựng giao dịch, chặn phía mua/bán, loại lệnh, lượng, giá, bước giá/khối lượng, số dư hoặc phí mạng không hợp lệ.                                                | MVP         |
| FR-ORDER-02   | Lệnh thị trường phải có báo giá và kiểm tra trước khi ký, kèm giới hạn giá thực hiện. Nếu báo giá hoặc ngữ cảnh đã cũ, không cho ký.                                      | MVP         |
| FR-ORDER-03   | Phần xem lại lệnh giới hạn/chỉ tạo thanh khoản nêu giá, lượng, thời hạn và phí áp dụng.                                                                                   | MVP         |
| FR-ORDER-04   | Lệnh còn mở, khớp một phần và thao tác hủy phản ánh trạng thái trên chuỗi.                                                                                                | MVP         |
| FR-ASSET-01   | Khi dùng BalanceManager, phần xem lại nạp/rút phải đúng tài sản, lượng và địa chỉ nhận. Chủ ví phải ký và kết quả phải được đối chiếu trên chuỗi.                         | MVP nếu cần |
| FR-TX-01      | Phân biệt chờ ký, đã gửi, đã xác nhận, thất bại, bị từ chối và chưa rõ kết quả. Với trạng thái chưa rõ, giữ mã giao dịch, không tự gửi lại và cho phép kiểm tra tiếp.     | MVP         |
| FR-TX-02      | Sau khi tải lại trang, khôi phục việc theo dõi mã giao dịch và mở đúng Sui Explorer theo mạng đã gửi.                                                                     | MVP         |
| FR-HISTORY-01 | Lịch sử/giao dịch khớp có phân trang, nguồn và thời điểm cập nhật. Bộ lập chỉ mục chỉ là dữ liệu tổng hợp. Nếu nguồn lỗi, thao tác trực tiếp qua giao thức vẫn dùng được. | Beta        |
| FR-PRICE-01   | Giá khớp lệnh lấy từ DeepBook. Giá tham khảo (nếu có) phải gắn nhãn riêng. Khi thiếu giá, đánh dấu tổng danh mục chưa đầy đủ hoặc chưa thể tính.                          | Beta        |

## Yêu cầu phi chức năng

| ID            | Tiêu chí chấp nhận                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| NFR-SEC-01    | Rà soát API, nhật ký và nơi lưu trữ để xác nhận không nhận, lưu hoặc ghi nhật ký từ khôi phục, khóa riêng hay bí mật ký giao dịch. |
| NFR-SEC-02    | Có danh sách cho phép mạng, mã gói/đối tượng, pool và tài sản. Test âm phải từ chối các giá trị không hợp lệ.                      |
| NFR-DATA-01   | Lượng trên chuỗi dùng số nguyên chính xác hoặc chuỗi số nguyên. Test số lẻ, làm tròn và biên bước giá/khối lượng.                  |
| NFR-REL-01    | Thử đọc có số lần lại giới hạn. Test tranh chấp và bảo đảm không gửi lại giao dịch ghi khi chưa biết lần trước đã được nhận chưa.  |
| NFR-A11Y-01   | Luồng giao dịch dùng được bằng bàn phím, có vị trí focus nhìn thấy, nhãn và thông báo trạng thái cho công nghệ hỗ trợ.             |
| NFR-OBS-01    | Mã lỗi ổn định, mã yêu cầu, nhật ký đã ẩn dữ liệu nhạy cảm và chẩn đoán RPC/mạng.                                                  |
| NFR-PERF-01   | Đo p50/p95 cho lần làm mới thị trường và kiểm tra giao dịch trước khi chốt SLA.                                                    |
| NFR-COMPAT-01 | Ghi ma trận trình duyệt, ví Sui và RPC/gRPC đã kiểm thử cùng bằng chứng trước phát hành.                                           |

## Dependency và cổng phát hành

| ID     | Điều kiện đóng                                                                                                                          |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| DEP-01 | Ghi kết quả kiểm tra nhanh nhà cung cấp, hạn mức và cách xử lý lỗi. Chỉ xác nhận có dự phòng khi đã kiểm tra nhà cung cấp thứ hai thật. |
| DEP-02 | Đối chiếu deployment, pool, loại tài sản và số lẻ từ nguồn chính thức. Có giao dịch thử được ký.                                        |
| DEP-03 | Có thể lặp lại quy trình nhận token Testnet mà không cần mua tài sản.                                                                   |
| DEP-04 | Kiểm tra các ví mục tiêu, đổi tài khoản/mạng và trường hợp người dùng từ chối ký.                                                       |
| DEP-05 | Kiểm tra biên và xem xét giao diện cho giới hạn giá, phí mạng dự phòng và độ mới báo giá.                                               |
| DEP-06 | Chọn cách đọc trực tiếp hay dùng bộ lập chỉ mục trước khi thêm cơ sở dữ liệu cho biểu đồ/lịch sử.                                       |

MVP chỉ hoàn tất khi lệnh thị trường và lệnh giới hạn được ký, xác nhận và đối chiếu bằng ví Testnet thật. Cần lưu mã giao dịch/Explorer cùng số dư và kết quả trước/sau. Các trường hợp từ chối ký, thiếu số dư/phí mạng, báo giá cũ, RPC lỗi và khôi phục giao dịch chưa rõ kết quả sau khi tải lại phải được kiểm tra. Không còn lỗi nghiêm trọng trong luồng tài sản. Các bước kiểm tra CI, đánh giá mã nguồn và ma trận tương thích cũng phải đạt. Báo giá mô phỏng, dữ liệu mẫu và cấu hình không thay thế bằng chứng giao dịch thật. [WHA-10](../testing/testnet-verification.md) vẫn đang thực hiện. Chưa có mã giao dịch tài sản thật được ghi nhận. Không tự đặt ngày hoàn tất.

Sui Mainnet cần PRD/ADR, threat model, vận hành, pháp lý và release evidence riêng. Quyết định hiện hành được quản lý dưới [`docs/architecture/adr/`](../architecture/adr/).
