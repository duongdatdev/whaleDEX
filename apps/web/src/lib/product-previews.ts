export const productPreviews = [
  {
    slug: 'outcomes',
    title: 'Dự đoán',
    description: 'Chọn thị trường để xem kết quả và điều kiện quyết toán.',
    columns: [],
    rows: [],
  },
  {
    slug: 'earn',
    presentation: {
      heading: 'Thị trường cho vay',
      filterIndex: 1,
      metrics: [
        ['Tài sản cung cấp', '1.000 DBUSDC'],
        ['Dư nợ mẫu', '200 DBUSDC'],
      ],
      view: 'table',
    },
    title: 'Earn',
    description: 'Theo dõi tài sản cho vay, tài sản thế chấp và khoản vay.',
    columns: ['Tài sản', 'Vai trò', 'APY mẫu', 'Hệ số vay'],
    rows: [
      {
        cells: ['DBUSDC', 'Cho vay', '3,2%', '75%'],
        detail: 'Lãi tích lũy theo lượng DBUSDC cung cấp.',
      },
      {
        cells: ['SUI', 'Thế chấp', '1,1%', '50%'],
        detail: 'Giá trị thế chấp thay đổi theo giá SUI.',
      },
    ],
  },
  {
    slug: 'vaults',
    presentation: {
      heading: 'Danh mục chiến lược',
      filterIndex: 1,
      metrics: [
        ['Tổng vốn hai vault', '200.000 DBUSDC'],
        ['Thời gian chờ rút', '24–48 giờ'],
      ],
      view: 'cards',
    },
    title: 'Vaults',
    description: 'Khám phá chiến lược và xem điều kiện tham gia từng vault.',
    columns: ['Vault', 'Chiến lược', 'TVL mẫu', 'Kỳ rút'],
    rows: [
      {
        cells: ['Whale Spot', 'Tạo lập thị trường', '120.000 DBUSDC', '24 giờ'],
        detail: 'Chiến lược đặt lệnh mua và bán trên sổ lệnh spot.',
      },
      {
        cells: ['Stable Reserve', 'Quản lý dự trữ', '80.000 DBUSDC', '48 giờ'],
        detail: 'Chiến lược phân bổ dự trữ giữa các tài sản ổn định.',
      },
    ],
  },
  {
    slug: 'staking',
    presentation: {
      heading: 'Danh sách validator',
      filterIndex: -1,
      metrics: [
        ['Tổng stake mẫu', '76.000 SUI'],
        ['Validator hoạt động', '2 / 2'],
      ],
      view: 'table',
    },
    title: 'Staking',
    description: 'Đối chiếu validator, phí và trạng thái ủy quyền.',
    columns: ['Validator', 'Hoa hồng', 'Trạng thái', 'Stake mẫu'],
    rows: [
      {
        cells: ['Validator A', '2%', 'Hoạt động', '45.000 SUI'],
        detail: 'Phí hoa hồng được trừ từ phần thưởng ủy quyền.',
      },
      {
        cells: ['Validator B', '3%', 'Hoạt động', '31.000 SUI'],
        detail: 'Phần thưởng phụ thuộc vào kết quả của validator.',
      },
    ],
  },
  {
    slug: 'referrals',
    presentation: {
      heading: 'Mã mời của bạn',
      filterIndex: -1,
      metrics: [
        ['Người được giới thiệu', '4'],
        ['Thưởng tích lũy', '16 DBUSDC'],
      ],
      view: 'cards',
    },
    title: 'Giới thiệu',
    description: 'Theo dõi mã mời và phần thưởng giới thiệu.',
    columns: ['Mã mẫu', 'Người tham gia', 'Thưởng mẫu'],
    rows: [
      {
        cells: ['WHALE-DEMO', '3', '12 DBUSDC'],
        detail: 'Tổng hợp lượt tham gia qua mã WHALE-DEMO.',
      },
      {
        cells: ['SPOT-DEMO', '1', '4 DBUSDC'],
        detail: 'Tổng hợp lượt tham gia qua mã SPOT-DEMO.',
      },
    ],
  },
  {
    slug: 'leaderboard',
    presentation: {
      heading: 'Bảng thành tích',
      filterIndex: -1,
      metrics: [
        ['Kỳ xếp hạng', '30 ngày'],
        ['Chỉ tiêu xếp hạng', 'Lãi/lỗ (PnL)'],
      ],
      view: 'table',
    },
    title: 'Xếp hạng',
    description: 'So sánh kết quả giao dịch trong kỳ 30 ngày.',
    columns: ['Hạng', 'Trader', 'PnL mẫu', 'ROI mẫu'],
    rows: [
      {
        cells: ['01', 'Trader A', '+1.240 DBUSDC', '8,2%'],
        detail: 'Xếp theo lãi lỗ trong kỳ 30 ngày.',
      },
      {
        cells: ['02', 'Trader B', '+980 DBUSDC', '6,1%'],
        detail: 'ROI tính trên vốn của tài khoản trong kỳ.',
      },
    ],
  },
  {
    slug: 'explorer',
    presentation: {
      heading: 'Hoạt động gần nhất',
      filterIndex: 1,
      metrics: [
        ['Khối mới nhất', '#1002'],
        ['Giao dịch trong mẫu', '2'],
      ],
      view: 'table',
    },
    title: 'Explorer',
    description: 'Tra cứu các khối và giao dịch mẫu.',
    columns: ['Khối', 'Loại giao dịch', 'Trạng thái'],
    rows: [
      {
        cells: ['1002', 'Đặt lệnh', 'Đã xác nhận'],
        detail: 'Khối chứa một giao dịch đặt lệnh giới hạn.',
      },
      {
        cells: ['1001', 'Hủy lệnh', 'Đã xác nhận'],
        detail: 'Khối chứa một yêu cầu hủy lệnh.',
      },
    ],
  },
  {
    slug: 'subAccounts',
    presentation: {
      heading: 'Phân bổ tài khoản',
      filterIndex: 1,
      metrics: [
        ['Tổng vốn mẫu', '1.250 DBUSDC'],
        ['Số tài khoản', '2'],
      ],
      view: 'cards',
    },
    title: 'Tài khoản phụ',
    description: 'Xem phân bổ số dư giữa các tài khoản giao dịch.',
    columns: ['Tài khoản', 'Loại', 'Vốn mẫu'],
    rows: [
      {
        cells: ['Chính', 'Tài khoản gốc', '1.000 DBUSDC'],
        detail: 'Tổng hợp vốn của tài khoản chính.',
      },
      {
        cells: ['Chiến lược A', 'Tài khoản phụ', '250 DBUSDC'],
        detail: 'Tách vốn cho một chiến lược giao dịch.',
      },
    ],
  },
  {
    slug: 'API',
    presentation: {
      heading: 'Danh sách ủy quyền',
      filterIndex: 2,
      metrics: [
        ['Ví còn hiệu lực', '1'],
        ['Ví hết hạn', '1'],
      ],
      view: 'table',
    },
    title: 'Ví API',
    description: 'Kiểm tra phạm vi và thời hạn ủy quyền.',
    columns: ['Tên ví', 'Phạm vi', 'Trạng thái'],
    rows: [
      {
        cells: ['Terminal demo', 'Đặt và hủy lệnh', 'Có hiệu lực'],
        detail: 'Quyền mẫu chỉ áp dụng cho hoạt động giao dịch.',
      },
      {
        cells: ['Bot demo', 'Đặt và hủy lệnh', 'Hết hạn'],
        detail: 'Cần cấp quyền mới khi hết hạn.',
      },
    ],
  },
  {
    slug: 'builderCodes',
    presentation: {
      heading: 'Quyền thu phí',
      filterIndex: 2,
      metrics: [
        ['Ứng dụng đã duyệt', '1'],
        ['Quyền đã thu hồi', '1'],
      ],
      view: 'table',
    },
    title: 'Phí ứng dụng',
    description: 'Kiểm tra ứng dụng được phép tính phí trên lệnh.',
    columns: ['Ứng dụng', 'Phí tối đa', 'Trạng thái'],
    rows: [
      {
        cells: ['Desk A', '0,01%', 'Đã duyệt'],
        detail: 'Phí chỉ áp dụng với lệnh gửi từ ứng dụng này.',
      },
      {
        cells: ['Desk B', '0,02%', 'Đã thu hồi'],
        detail: 'Quyền tính phí của ứng dụng đã kết thúc.',
      },
    ],
  },
  {
    slug: 'multiSig',
    presentation: {
      heading: 'Nhóm người ký',
      filterIndex: -1,
      metrics: [
        ['Nhóm tài khoản', '2'],
        ['Ngưỡng phê duyệt', '2/3 · 3/5'],
      ],
      view: 'cards',
    },
    title: 'Đa chữ ký',
    description: 'Kiểm tra ngưỡng chữ ký cho từng nhóm tài khoản.',
    columns: ['Nhóm', 'Người ký', 'Ngưỡng'],
    rows: [
      {
        cells: ['Kho bạc', '3', '2 chữ ký'],
        detail: 'Cần hai trong ba người ký để thông qua yêu cầu.',
      },
      {
        cells: ['Vận hành', '5', '3 chữ ký'],
        detail: 'Cần ba trong năm người ký để thông qua yêu cầu.',
      },
    ],
  },
  {
    slug: 'points',
    presentation: {
      heading: 'Lịch sử theo kỳ',
      filterIndex: 2,
      metrics: [
        ['Điểm đã chốt', '95'],
        ['Điểm đang tính', '120'],
      ],
      view: 'cards',
    },
    title: 'Điểm',
    description: 'Xem điểm tích lũy theo kỳ.',
    columns: ['Kỳ', 'Điểm mẫu', 'Trạng thái'],
    rows: [
      {
        cells: ['Tuần 2', '120', 'Đang tính'],
        detail: 'Điểm trong kỳ đang mở có thể thay đổi.',
      },
      {
        cells: ['Tuần 1', '95', 'Đã chốt'],
        detail: 'Điểm đã tổng kết khi kết thúc kỳ.',
      },
    ],
  },
  {
    slug: 'fundingComparison',
    presentation: {
      heading: 'Funding theo thị trường',
      filterIndex: -1,
      metrics: [
        ['Chu kỳ so sánh', '8 giờ'],
        ['Nguồn mô phỏng', '2 sàn'],
      ],
      view: 'table',
    },
    title: 'So sánh funding',
    description: 'Đối chiếu tỷ lệ funding quy đổi về cùng kỳ 8 giờ.',
    columns: ['Thị trường', 'Sàn A', 'Sàn B'],
    rows: [
      {
        cells: ['BTC', '0,010%', '0,008%'],
        detail: 'Chênh lệch mẫu là 0,002 điểm phần trăm.',
      },
      {
        cells: ['ETH', '0,006%', '0,009%'],
        detail: 'Chênh lệch mẫu là 0,003 điểm phần trăm.',
      },
    ],
  },
  {
    slug: 'announcements',
    presentation: {
      heading: 'Bản tin thị trường',
      filterIndex: 1,
      metrics: [
        ['Chủ đề', 'Niêm yết · Giao dịch'],
        ['Số bản tin', '2'],
      ],
      view: 'articles',
    },
    title: 'Thông báo',
    description: 'Đọc cập nhật về thị trường và sản phẩm.',
    columns: ['Tiêu đề', 'Chủ đề'],
    rows: [
      {
        cells: ['Mở thị trường thử nghiệm', 'Niêm yết'],
        detail: 'Thị trường mẫu mở để thử các luồng xem giá và đặt lệnh.',
      },
      {
        cells: ['Thay đổi bước giá', 'Giao dịch'],
        detail: 'Bước giá quy định khoảng cách nhỏ nhất giữa hai mức giá đặt lệnh.',
      },
    ],
  },
];
