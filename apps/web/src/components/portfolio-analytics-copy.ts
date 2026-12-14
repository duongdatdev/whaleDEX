const coverageReasonCopy: Record<string, string> = {
  'Fill history is incomplete.': 'Lịch sử lệnh khớp chưa đầy đủ.',
  'No fills observed.': 'Chưa ghi nhận lệnh khớp.',
  'FIFO cost basis covers verified fills for this account; outside inventory movements may affect the result.':
    'Giá vốn FIFO được tính từ lệnh khớp đã xác minh; biến động token bên ngoài có thể làm sai lệch kết quả.',
  'Some inventory or disposals lack reconciled FIFO cost basis.':
    'Một phần số dư hoặc giao dịch bán chưa đủ dữ liệu để đối chiếu giá vốn FIFO.',
  'Fill history reached the indexer limit.':
    'Lịch sử lệnh khớp đã chạm giới hạn dữ liệu từ bộ lập chỉ mục.',
  'External deposits, withdrawals, and swaps are not included in this observed ledger.':
    'Sổ ghi nhận này chưa bao gồm khoản nạp, rút và swap bên ngoài.',
  'Wallet activity could not be checked for manager transfers.':
    'Không thể kiểm tra hoạt động ví để đối chiếu chuyển khoản giao dịch.',
  'Recent wallet activity reached the provider limit.':
    'Hoạt động ví gần đây đã chạm giới hạn dữ liệu từ nhà cung cấp.',
  'A manager SUI transfer has no observed FIFO basis.':
    'Chưa xác định được giá vốn FIFO cho lần chuyển SUI trong tài khoản giao dịch.',
  'Some recent wallet transactions could not be classified.':
    'Chưa phân loại được một số giao dịch ví gần đây.',
  'Some SUI balance has no observed FIFO acquisition basis.':
    'Một phần số dư SUI chưa có lệnh mua được xác minh để xác định giá vốn FIFO.',
  'DEEP-denominated fees have no verified DBUSDC conversion.':
    'Chưa có tỷ giá DBUSDC đã xác minh cho các khoản phí DEEP.',
  'DEEP_SUI fills are observed but not valued in DBUSDC.':
    'Đã ghi nhận lệnh khớp DEEP/SUI nhưng chưa thể quy đổi sang DBUSDC.',
  'Current SUI/DBUSDC price is unavailable.': 'Chưa có giá SUI/DBUSDC hiện tại.',
  'A raw balance exceeds the safe numeric display range.':
    'Số dư vượt phạm vi số an toàn để hiển thị.',
};

export function localizeCoverageReason(reason: string): string {
  return coverageReasonCopy[reason] ?? reason;
}
