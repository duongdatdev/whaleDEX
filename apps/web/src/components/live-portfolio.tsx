'use client';
import { useState, type FormEvent } from 'react';
import { portfolioWalletSchema, type PortfolioWallet } from '@whaledex/shared';
import styles from '../app/assets/portfolio.module.css';

export function formatRawAmount(raw: string, decimals: number) {
  const padded = raw.padStart(decimals + 1, '0');
  if (!decimals) return padded;
  const fraction = padded.slice(-decimals).replace(/0+$/, '');
  return padded.slice(0, -decimals) + (fraction ? '.' + fraction : '');
}
export function LivePortfolio() {
  const [wallet, setWallet] = useState<PortfolioWallet>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = String(new FormData(event.currentTarget).get('address')).trim().toLowerCase();
    setPending(true);
    setWallet(undefined);
    setError('');
    try {
      const response = await fetch(
        '/api/application/portfolio?address=' + encodeURIComponent(address),
        { cache: 'no-store' },
      );
      if (!response.ok)
        throw new Error('Không đọc được danh mục Testnet. Kiểm tra địa chỉ rồi thử lại.');
      setWallet(portfolioWalletSchema.parse(await response.json()));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className={styles.positions} aria-label="Tổng quan danh mục Testnet">
      <h2>Số dư ví Testnet</h2>
      <form onSubmit={load}>
        <label>
          Địa chỉ ví Sui
          <input name="address" required pattern="0x[a-fA-F0-9]{64}" placeholder="0x…" />
        </label>
        <button className="btn btn-primary" disabled={pending}>
          Đọc số dư
        </button>
      </form>
      <p>
        Chỉ đọc số dư ví. Số dư BalanceManager và token khác nằm trong phần tài khoản bên dưới. Chưa
        quy đổi thành tổng giá trị hoặc lãi/lỗ.
      </p>
      {pending && <p role="status">Đang đọc số dư Testnet…</p>}
      {error && <p role="alert">{error}</p>}
      {wallet ? (
        <>
          <p>Cập nhật: {new Date(wallet.updatedAt).toLocaleString('vi-VN')}</p>
          <table>
            <caption>Số dư token do nhà cung cấp Testnet trả về</caption>
            <thead>
              <tr>
                <th>Token</th>
                <th>Số lượng</th>
              </tr>
            </thead>
            <tbody>
              {wallet.balances.map((coin) => (
                <tr key={coin.coinType}>
                  <th>{coin.symbol}</th>
                  <td>{formatRawAmount(coin.raw, coin.decimals)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!wallet.balances.length && <p>Ví chưa có token được hỗ trợ.</p>}
        </>
      ) : (
        !pending && !error && <p>Nhập địa chỉ ví để đọc danh mục.</p>
      )}
    </section>
  );
}
