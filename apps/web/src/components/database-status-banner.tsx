'use client';

import { useEffect, useState } from 'react';
import { storageStatusResponseSchema, type StorageState } from '@whaledex/shared/storage-status';

const messages: Record<Exclude<StorageState, 'ready'>, string> = {
  not_configured:
    'Lưu trữ chưa được cấu hình. Đăng nhập, lịch sử và cảnh báo đang tạm dừng; giao dịch trên Sui vẫn khả dụng.',
  connecting:
    'Đang kết nối kho dữ liệu. Đăng nhập, lịch sử và cảnh báo sẽ khả dụng khi kết nối hoàn tất.',
  unavailable:
    'Kho dữ liệu đang mất kết nối. Đăng nhập, lịch sử và cảnh báo tạm dừng; số dư ví và giao dịch trên Sui vẫn khả dụng.',
  migration_failed:
    'Kho dữ liệu cần hoàn tất cập nhật schema. Đăng nhập, lịch sử và cảnh báo đang tạm dừng.',
};

export function DatabaseStatusBanner() {
  const [status, setStatus] = useState<StorageState | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const response = await fetch('/api/application/status', { cache: 'no-store' });
        if (!response.ok) throw new Error('status unavailable');
        const result = storageStatusResponseSchema.parse(await response.json());
        if (active) setStatus(result.storage.status);
      } catch {
        if (active) setStatus('unavailable');
      }
    };
    void check();
    const timer = setInterval(() => void check(), 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (!status || status === 'ready') return null;
  return (
    <div className="database-status-banner" role="status" aria-live="polite">
      {messages[status]}
    </div>
  );
}
