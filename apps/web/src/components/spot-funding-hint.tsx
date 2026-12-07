import Link from 'next/link';

export type FundingShortfall = 'input' | 'fee' | 'gas';

export function SpotFundingHint({
  kind,
  token,
  canDeposit,
}: {
  kind: FundingShortfall;
  token: 'SUI' | 'DBUSDC' | 'DEEP';
  canDeposit: boolean;
}) {
  const coin = kind === 'fee' ? 'DEEP' : kind === 'gas' ? 'SUI' : token;
  const title =
    kind === 'gas'
      ? 'Thiếu SUI trong ví để trả gas'
      : kind === 'fee'
        ? 'Thiếu DEEP trong tài khoản giao dịch để trả phí'
        : `Thiếu ${coin} trong tài khoản giao dịch để đặt lệnh`;
  const deposit = canDeposit && kind !== 'gas';
  return (
    <div className="funding-hint">
      <strong>{title}</strong>
      <Link href={deposit ? '/assets#account-heading' : '/help#get-testnet-tokens'}>
        {deposit ? `Nạp ${coin}` : `Cách nhận ${coin} Testnet`} →
      </Link>
    </div>
  );
}
