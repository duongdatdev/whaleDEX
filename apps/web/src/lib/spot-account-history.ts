import type { SpotAccountHistory } from '@whaledex/shared';
export {
  historyLimit,
  historyDays,
  managerId,
  normalizeAccountHistory,
  type SpotAccountHistory,
} from '@whaledex/shared';
export function spotOrderStatus(order: SpotAccountHistory['orders'][number]) {
  switch (order.current_status.toLowerCase()) {
    case 'filled':
      return 'Đã khớp';
    case 'canceled':
    case 'cancelled':
      return order.filled_quantity > 0 ? 'Đã hủy phần còn lại' : 'Đã hủy';
    case 'expired':
      return 'Đã hết hạn';
    case 'placed':
    case 'open':
      return order.filled_quantity > 0 ? 'Khớp một phần' : 'Đang chờ';
    case 'partiallyfilled':
    case 'partially_filled':
      return 'Khớp một phần';
    default:
      return order.current_status;
  }
}
