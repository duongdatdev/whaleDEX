'use client';

import { useState } from 'react';

type Operation = { actions: string[]; field: string; numeric?: boolean };
const operations: Record<string, Operation> = {
  earn: { actions: ['Cung cấp', 'Rút', 'Vay', 'Trả nợ'], field: 'Số lượng', numeric: true },
  vaults: { actions: ['Nạp vào vault', 'Rút khỏi vault'], field: 'Số lượng DBUSDC', numeric: true },
  staking: { actions: ['Ủy quyền', 'Hủy ủy quyền'], field: 'Số lượng SUI', numeric: true },
  outcomes: { actions: ['Chọn Có', 'Chọn Không'], field: 'Số hợp đồng', numeric: true },
  referrals: { actions: ['Nhập mã', 'Tạo mã'], field: 'Mã giới thiệu' },
  subAccounts: { actions: ['Tạo tài khoản phụ'], field: 'Tên tài khoản' },
  API: { actions: ['Xem trước ủy quyền'], field: 'Địa chỉ ví API công khai' },
  multiSig: { actions: ['Cập nhật người ký'], field: 'Địa chỉ công khai của người ký' },
  builderCodes: { actions: ['Xem trước thu hồi quyền'], field: 'Tên ứng dụng' },
};

export function PreviewAction({ section, subject }: { section: string; subject: string }) {
  const operation = operations[section];
  const [action, setAction] = useState(operation?.actions[0] ?? '');
  const [value, setValue] = useState('');
  const [review, setReview] = useState(false);
  if (!operation) return null;
  return (
    <form
      className="preview-action"
      onSubmit={(event) => {
        event.preventDefault();
        setReview(true);
      }}
    >
      <label>
        Thao tác
        <select
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setReview(false);
          }}
        >
          {operation.actions.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
      <label>
        {operation.field}
        <input
          required
          type={operation.numeric ? 'number' : 'text'}
          step={section === 'outcomes' ? '1' : 'any'}
          min={operation.numeric ? (section === 'outcomes' ? '1' : '0.000000001') : undefined}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setReview(false);
          }}
        />
      </label>
      <button disabled={!value.trim()} type="submit">
        Xem trước
      </button>
      {review && (
        <output>
          <strong>
            {action} · {subject}
          </strong>
          <br />
          {operation.field}: {value}
          <br />
          Bản xem trước dùng dữ liệu mô phỏng.
        </output>
      )}
    </form>
  );
}
