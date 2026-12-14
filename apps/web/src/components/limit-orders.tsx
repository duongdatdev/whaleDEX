'use client';

import {
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatUnits } from '../lib/amounts';
import { GAS_BUDGET, getMarket, type MarketId } from '../lib/deepbook';
import { priceDecimals } from '../lib/deepbook-orders';
import {
  prepareAccountAction,
  readManagerIds,
  readTradingAccount,
  getTradingCoins,
  type AccountAction,
  type TradingAccount,
  type TradingCoin,
} from '../lib/deepbook-orders';
import type { TradingTransaction } from './use-trading-transaction';
import { LimitOrderForm } from './limit-order-form';
import { SpotActivity } from './spot-activity';
import { OpenOrders } from './open-orders';
import styles from './funding-account.module.css';

export function LimitOrders({
  tracker,
  version,
  now,
  spot = false,
  fundingOnly = false,
  lotSize,
  marketId = 'SUI_DBUSDC',
}: {
  tracker: TradingTransaction;
  version: number;
  now: number;
  spot?: boolean;
  fundingOnly?: boolean;
  lotSize?: number;
  marketId?: MarketId;
}) {
  const account = useCurrentAccount();
  const client = useCurrentClient();
  const network = useCurrentNetwork();
  if (
    !account ||
    network !== 'testnet' ||
    !account.chains.includes('sui:testnet') ||
    client.network !== 'testnet'
  ) {
    const wrongNetwork =
      !!account && (network !== 'testnet' || !account.chains.includes('sui:testnet'));
    const connectMessage = wrongNetwork
      ? 'Ví đã kết nối nhưng không ở Sui Testnet. Chọn mạng Sui Testnet trong ví rồi tải lại trang.'
      : 'Kết nối ví Sui Testnet để tạo tài khoản giao dịch và đặt lệnh.';
    return (
      <>
        <section
          id="account-heading"
          className={`panel ${spot ? 'spot-account' : 'full-width'}`}
          aria-labelledby="limit-heading"
          tabIndex={spot || fundingOnly ? -1 : undefined}
        >
          {!spot && (
            <h2 id="limit-heading">{fundingOnly ? 'Tài khoản giao dịch' : 'Lệnh giới hạn'}</h2>
          )}
          {spot && <LimitOrderForm tracker={tracker} now={now} spot marketId={marketId} />}
          {!spot && <p>{connectMessage}</p>}
        </section>
        {(spot || fundingOnly) && (
          <SpotActivity
            id={fundingOnly ? 'activity' : 'open-orders'}
            marketId={marketId}
            balances={
              spot ? (
                <div>
                  <h2>Tài khoản giao dịch</h2>
                  <p>
                    {connectMessage} Số dư ví, khả dụng, đang khóa và đã quyết toán hiển thị tại
                    đây.
                  </p>
                </div>
              ) : undefined
            }
          />
        )}
      </>
    );
  }
  return (
    <TradingAccountDesk
      key={`${account.address}:${client.network}`}
      owner={account.address}
      tracker={tracker}
      version={version}
      now={now}
      spot={spot}
      fundingOnly={fundingOnly}
      lotSize={lotSize}
      marketId={marketId}
    />
  );
}

function TradingAccountDesk({
  owner,
  tracker,
  version,
  now,
  spot,
  fundingOnly,
  lotSize,
  marketId,
}: {
  owner: string;
  tracker: TradingTransaction;
  version: number;
  now: number;
  spot: boolean;
  fundingOnly: boolean;
  lotSize?: number;
  marketId: MarketId;
}) {
  const client = useCurrentClient();
  const kit = useDAppKit();
  const [ids, setIds] = useState<string[]>();
  const [manager, setManager] = useState('');
  const [data, setData] = useState<TradingAccount>();
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [kind, setKind] = useState<'deposit' | 'withdraw'>('deposit');
  const [coin, setCoin] = useState<TradingCoin>();
  const [amount, setAmount] = useState('');
  const [orderDraft, setOrderDraft] = useState<{
    side: 'buy' | 'sell';
    price: string;
    quantity: string;
    replaceOrderId: string;
  }>();
  const [message, setMessage] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [review, setReview] = useState<{
    prepared: Awaited<ReturnType<typeof prepareAccountAction>>;
    action: AccountAction;
  }>();
  const request = useRef(0);
  const lock = useRef(false);
  const busy = preparing || tracker.busy || tracker.unresolved;
  const tradingCoins = getTradingCoins(marketId);
  const selectedCoin = tradingCoins.some((item) => item.symbol === coin)
    ? coin!
    : (tradingCoins[0]!.symbol as TradingCoin);

  function invalidate() {
    request.current++;
    setReview(undefined);
    setMessage('');
  }
  useEffect(() => {
    let previous = kit.stores.$connection.get().account;
    return kit.stores.$connection.subscribe(({ account }) => {
      if (previous === account) return;
      previous = account;
      request.current++;
      setReview(undefined);
    });
  }, [kit]);
  useEffect(() => {
    let active = true;
    const generation = request;
    (async () => {
      setLoading(true);
      setLoadError(false);
      setReview(undefined);
      try {
        const managers = await readManagerIds(client, owner, marketId);
        const selected = managers.includes(manager) ? manager : (managers[0] ?? '');
        const account = selected
          ? await readTradingAccount(client, owner, selected, marketId)
          : undefined;
        if (active) {
          setIds(managers);
          setData(account);
        }
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      generation.current++;
    };
  }, [client, owner, manager, marketId, refresh, version]);

  async function preview(action: AccountAction) {
    if (lock.current || busy) return;
    lock.current = true;
    setPreparing(true);
    invalidate();
    const id = request.current;
    try {
      const prepared = await prepareAccountAction(client, owner, action, marketId);
      if (request.current === id && kit.stores.$connection.get().account?.address === owner)
        setReview({ prepared, action });
    } catch (error) {
      if (request.current === id)
        setMessage(
          error instanceof Error && !/https?:/.test(error.message)
            ? error.message
            : 'Không thể chuẩn bị giao dịch. Làm mới và thử lại.',
        );
    } finally {
      lock.current = false;
      setPreparing(false);
    }
  }
  async function sign() {
    if (!review || lock.current || busy) return;
    lock.current = true;
    try {
      await tracker.execute(review.prepared);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể yêu cầu ký.');
    } finally {
      setReview(undefined);
      lock.current = false;
    }
  }

  const balancesContent = spot ? (
    <>
      <div className="row">
        <h2>Tài khoản giao dịch</h2>
        <button
          disabled={loading || preparing || tracker.busy}
          onClick={() => {
            invalidate();
            setRefresh((n) => n + 1);
          }}
        >
          Làm mới tài khoản
        </button>
      </div>
      <p>
        BalanceManager giữ tài sản đặt lệnh trên DeepBook. Bạn kiểm soát nạp và rút bằng ví cá nhân.
      </p>
      {loading && !data ? (
        <p role="status">Đang đọc tài khoản on-chain…</p>
      ) : loadError && !data ? (
        <p role="alert">Không đọc được tài khoản. Hãy làm mới trước khi giao dịch.</p>
      ) : ids?.length === 0 ? (
        <>
          <p>Ví chưa có BalanceManager đã đăng ký. Tạo tài khoản rồi nạp token để đặt lệnh.</p>
          <p>
            <button disabled={busy} onClick={() => preview({ kind: 'create' })}>
              Xem lại tạo tài khoản
            </button>
          </p>
        </>
      ) : (
        data && (
          <>
            <label className="manager-picker">
              BalanceManager
              <select
                value={data.manager}
                disabled={busy}
                onChange={(e) => {
                  invalidate();
                  setData(undefined);
                  setManager(e.target.value);
                }}
              >
                {ids?.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
            <div
              className="table-scroll spot-funds"
              role="region"
              aria-label="Số dư Spot"
              tabIndex={0}
            >
              <table>
                <caption>Số dư tài khoản Spot</caption>
                <thead>
                  <tr>
                    <th scope="col">Token</th>
                    <th scope="col">Khả dụng</th>
                    <th scope="col">Đang khóa</th>
                    <th scope="col">Đã quyết toán</th>
                  </tr>
                </thead>
                <tbody>
                  {tradingCoins.map(({ symbol, decimals }) => (
                    <tr key={symbol}>
                      <th scope="row">{symbol}</th>
                      <td>{formatUnits(data.available[symbol], decimals)}</td>
                      <td>{formatUnits(data.locked[symbol], decimals)}</td>
                      <td>{formatUnits(data.settled[symbol], decimals)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="spot-funds">
              Số dư đang khóa và đã quyết toán thuộc pool {getMarket(marketId).base.symbol}/
              {getMarket(marketId).quote.symbol}.{' '}
              <Link href="/assets#account-heading">Nạp / rút</Link>
            </p>
            {loading && <p role="status">Đang cập nhật số dư…</p>}
            {loadError && (
              <p role="alert">
                Không cập nhật được số dư mới. Thao tác bị khóa đến khi làm mới thành công.
              </p>
            )}
          </>
        )
      )}
      {message && <p role="alert">{message}</p>}
      {review && (
        <div className="review" aria-label="Xem lại thao tác tài khoản">
          <h3>{review.prepared.action} · Sui Testnet</h3>
          {review.action.kind !== 'create' && (
            <>
              <p className="mono address">Manager ID: {review.action.manager}</p>
              <p>
                {review.action.kind === 'deposit' ? 'Nạp' : 'Rút'}: {review.action.amount}{' '}
                {review.action.coin}
              </p>
              <p className="mono address">
                Coin type:{' '}
                {
                  tradingCoins.find(
                    (coin) => review.action.kind !== 'create' && coin.symbol === review.action.coin,
                  )?.type
                }
              </p>
            </>
          )}
          <p className="mono address">
            {review.action.kind === 'withdraw' ? 'Ví nhận' : 'Ví sở hữu'}: {owner}
          </p>
          <p>
            Gas mô phỏng: {formatUnits(review.prepared.gasEstimate, 9)} SUI · Giới hạn gas:{' '}
            {formatUnits(GAS_BUDGET, 9)} SUI. Không có phí giao dịch sổ lệnh cho thao tác này.
          </p>
          <p>
            {now < review.prepared.expiresAt
              ? 'Kiểm tra thông tin trước khi mở ví ký.'
              : 'Bản xem lại hết hạn. Chuẩn bị giao dịch mới.'}
          </p>
          <div className="row">
            <button disabled={busy || now >= review.prepared.expiresAt} onClick={sign}>
              Xác nhận thao tác & ký
            </button>
            <button disabled={preparing || tracker.busy} onClick={invalidate}>
              Đóng bản xem lại
            </button>
          </div>
        </div>
      )}
    </>
  ) : undefined;

  return (
    <>
      {spot ? (
        <section
          id="account-heading"
          className="panel spot-account"
          aria-label="Đặt lệnh Spot"
          tabIndex={-1}
        >
          {data ? (
            <LimitOrderForm
              key={`limit:${data.manager}:${marketId}`}
              account={data}
              tracker={tracker}
              now={now}
              disabled={loading || loadError}
              spot
              lotSize={lotSize}
              marketId={marketId}
              draft={orderDraft}
            />
          ) : (
            <LimitOrderForm tracker={tracker} now={now} spot marketId={marketId} />
          )}
        </section>
      ) : (
        <section
          id="account-heading"
          className={`panel full-width ${fundingOnly ? styles.account : ''}`}
          aria-labelledby="account-title"
          tabIndex={fundingOnly ? -1 : undefined}
        >
          <div className="row">
            <h2 id="account-title">Tài khoản giao dịch</h2>
            <div className={fundingOnly ? styles.accountActions : undefined}>
              {fundingOnly && data && now - data.updatedAt > 30000 && (
                <span className={styles.staleHint}>Dữ liệu cũ · làm mới trước khi thao tác</span>
              )}
              <button
                className={fundingOnly ? styles.refresh : undefined}
                disabled={loading || preparing || tracker.busy}
                onClick={() => {
                  invalidate();
                  setRefresh((n) => n + 1);
                }}
              >
                {fundingOnly ? 'Làm mới' : 'Làm mới tài khoản'}
              </button>
            </div>
          </div>
          {!fundingOnly && (
            <p>
              BalanceManager giữ tài sản đặt lệnh trên DeepBook. Bạn kiểm soát nạp và rút bằng ví cá
              nhân.
            </p>
          )}
          {loading && !data ? (
            <p role="status">Đang đọc tài khoản on-chain…</p>
          ) : loadError && !data ? (
            <p role="alert">Không đọc được tài khoản. Hãy làm mới trước khi giao dịch.</p>
          ) : ids?.length === 0 ? (
            <>
              <p>Ví chưa có BalanceManager đã đăng ký. Tạo tài khoản rồi nạp token để đặt lệnh.</p>
              <p>
                <button disabled={busy} onClick={() => preview({ kind: 'create' })}>
                  Xem lại tạo tài khoản
                </button>
              </p>
            </>
          ) : (
            data && (
              <>
                {fundingOnly ? (
                  <div className={styles.metaBar} role="group" aria-label="Thông tin tài khoản">
                    <div className={styles.metaItem}>
                      <span>Manager ID</span>
                      <div className={styles.metaValue}>
                        <code>{`${data.manager.slice(0, 8)}…${data.manager.slice(-6)}`}</code>
                        <details className={styles.fullId}>
                          <summary>Hiện đầy đủ Manager ID</summary>
                          <code>{data.manager}</code>
                        </details>
                      </div>
                    </div>
                    <div className={styles.metaItem}>
                      <span>Cặp lệnh</span>
                      <strong>
                        {getMarket(marketId).base.symbol}/{getMarket(marketId).quote.symbol}
                      </strong>
                    </div>
                    <div className={styles.metaItem}>
                      <span>Cập nhật</span>
                      <strong>
                        {Math.max(0, Math.floor((now - data.updatedAt) / 1000))} giây trước
                      </strong>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mono address">Manager ID: {data.manager}</p>
                    <p>
                      Cập nhật {Math.max(0, Math.floor((now - data.updatedAt) / 1000))} giây trước
                      {now - data.updatedAt > 30000 ? ' · Dữ liệu cũ, hãy làm mới' : ''}. Số dư khóa
                      và quyết toán bên dưới thuộc {getMarket(marketId).base.symbol}/
                      {getMarket(marketId).quote.symbol}.
                    </p>
                  </>
                )}
                <div
                  className={`table-scroll ${fundingOnly ? styles.balanceTable : ''}`}
                  role="region"
                  aria-label="Số dư tài khoản"
                  tabIndex={0}
                >
                  <table>
                    <caption>{fundingOnly ? 'Số dư' : 'Số dư ví và DeepBook'}</caption>
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th>Trong ví</th>
                        <th>Khả dụng</th>
                        <th>Đang khóa</th>
                        <th>Đã quyết toán</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tradingCoins.map((coin, index) => (
                        <tr key={coin.symbol}>
                          <th scope="row">
                            {fundingOnly ? (
                              <span className={styles.coin}>
                                <span
                                  aria-hidden="true"
                                  className={`${styles.coinIcon} ${styles[coin.symbol.toLowerCase()]}`}
                                >
                                  {coin.symbol.slice(0, 1)}
                                </span>
                                {coin.symbol}
                              </span>
                            ) : (
                              coin.symbol
                            )}
                          </th>
                          <td>{formatUnits(data.wallet[index]!, coin.decimals)}</td>
                          <td>{formatUnits(data.available[coin.symbol], coin.decimals)}</td>
                          <td>{formatUnits(data.locked[coin.symbol], coin.decimals)}</td>
                          <td>{formatUnits(data.settled[coin.symbol], coin.decimals)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {fundingOnly ? (
                  <details className={styles.balanceGuide}>
                    <summary>Cách đọc số dư</summary>
                    <p>BalanceManager giữ tài sản bạn nạp để sử dụng cho lệnh DeepBook.</p>
                    <dl>
                      <div>
                        <dt>Khả dụng</dt>
                        <dd>Tiền trong Manager, có thể dùng cho lệnh.</dd>
                      </div>
                      <div>
                        <dt>Đang khóa</dt>
                        <dd>Tiền dành cho lệnh đang mở.</dd>
                      </div>
                      <div>
                        <dt>Đã quyết toán</dt>
                        <dd>Tiền tại pool; được thu về Manager khi rút.</dd>
                      </div>
                    </dl>
                  </details>
                ) : (
                  <p>
                    Khả dụng là tiền trong Manager; đã quyết toán là tiền tại pool, được thu về
                    Manager khi rút. Tài sản đang khóa cần hủy lệnh trước khi rút.
                  </p>
                )}
                {fundingOnly && Object.values(data.locked).some((amount) => amount > 0n) && (
                  <p className={styles.lockedHint}>
                    Có tài sản đang khóa. Hủy lệnh tương ứng trước khi rút.
                  </p>
                )}
                <form
                  className={`trade-form account-form ${fundingOnly ? styles.fundingForm : ''}`}
                  onSubmit={(e) => {
                    e.preventDefault();
                    preview({ kind, manager: data.manager, coin: selectedCoin, amount });
                  }}
                >
                  {fundingOnly ? (
                    <fieldset className={styles.actionTabs}>
                      <legend>Thao tác tài sản</legend>
                      <button
                        type="button"
                        aria-pressed={kind === 'deposit'}
                        disabled={busy}
                        onClick={() => {
                          setKind('deposit');
                          invalidate();
                        }}
                      >
                        Nạp vào tài khoản
                      </button>
                      <button
                        type="button"
                        aria-pressed={kind === 'withdraw'}
                        disabled={busy}
                        onClick={() => {
                          setKind('withdraw');
                          invalidate();
                        }}
                      >
                        Rút về ví
                      </button>
                    </fieldset>
                  ) : (
                    <label>
                      Thao tác tài sản
                      <select
                        value={kind}
                        disabled={busy}
                        onChange={(e) => {
                          setKind(e.target.value as typeof kind);
                          invalidate();
                        }}
                      >
                        <option value="deposit">Nạp vào tài khoản</option>
                        <option value="withdraw">Rút về ví</option>
                      </select>
                    </label>
                  )}
                  <label>
                    Token nạp/rút
                    <select
                      value={selectedCoin}
                      disabled={busy}
                      onChange={(e) => {
                        setCoin(e.target.value as TradingCoin);
                        invalidate();
                      }}
                    >
                      {tradingCoins.map((coin) => (
                        <option key={coin.symbol}>{coin.symbol}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Số lượng nạp/rút
                    <input
                      inputMode="decimal"
                      value={amount}
                      disabled={busy}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        invalidate();
                      }}
                      required
                    />
                  </label>
                  <button disabled={busy || !amount}>
                    Xem lại {kind === 'deposit' ? 'nạp' : 'rút'} token
                  </button>
                </form>
                {loading && <p role="status">Đang cập nhật số dư…</p>}
                {loadError && (
                  <p role="alert">
                    Không cập nhật được số dư mới. Thao tác bị khóa đến khi làm mới thành công.
                  </p>
                )}
                {!fundingOnly && (
                  <LimitOrderForm
                    key={`limit:${data.manager}:${marketId}`}
                    account={data}
                    tracker={tracker}
                    now={now}
                    disabled={loading || loadError}
                    spot={false}
                    lotSize={lotSize}
                    marketId={marketId}
                    draft={orderDraft}
                  />
                )}
              </>
            )
          )}
          {message && <p role="alert">{message}</p>}
          {review && (
            <div className="review" aria-label="Xem lại thao tác tài khoản">
              <h3>{review.prepared.action} · Sui Testnet</h3>
              {review.action.kind !== 'create' && (
                <>
                  <p className="mono address">Manager ID: {review.action.manager}</p>
                  <p>
                    {review.action.kind === 'deposit' ? 'Nạp' : 'Rút'}: {review.action.amount}{' '}
                    {review.action.coin}
                  </p>
                  <p className="mono address">
                    Coin type:{' '}
                    {
                      tradingCoins.find(
                        (coin) =>
                          review.action.kind !== 'create' && coin.symbol === review.action.coin,
                      )?.type
                    }
                  </p>
                </>
              )}
              <p className="mono address">
                {review.action.kind === 'withdraw' ? 'Ví nhận' : 'Ví sở hữu'}: {owner}
              </p>
              <p>
                Gas mô phỏng: {formatUnits(review.prepared.gasEstimate, 9)} SUI · Giới hạn gas:{' '}
                {formatUnits(GAS_BUDGET, 9)} SUI. Không có phí giao dịch sổ lệnh cho thao tác này.
              </p>
              <p>
                {now < review.prepared.expiresAt
                  ? 'Kiểm tra thông tin trước khi mở ví ký.'
                  : 'Bản xem lại hết hạn. Chuẩn bị giao dịch mới.'}
              </p>
              <div className="row">
                <button disabled={busy || now >= review.prepared.expiresAt} onClick={sign}>
                  Xác nhận thao tác & ký
                </button>
                <button disabled={preparing || tracker.busy} onClick={invalidate}>
                  Đóng bản xem lại
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      {(data || spot || fundingOnly) && (
        <SpotActivity
          balances={balancesContent}
          id={fundingOnly ? 'activity' : 'open-orders'}
          owner={owner}
          manager={data?.manager}
          version={version}
          marketId={marketId}
          className={fundingOnly ? styles.activity : undefined}
        >
          {data ? (
            <OpenOrders
              key={`open:${data.manager}`}
              owner={owner}
              manager={data.manager}
              version={data.updatedAt}
              now={now}
              tracker={tracker}
              disabled={loading || loadError}
              marketId={marketId}
              fundingOnly={fundingOnly}
              onReplace={
                fundingOnly
                  ? undefined
                  : (order) => {
                      const market = getMarket(marketId);
                      setOrderDraft({
                        side: order.side,
                        price: formatUnits(order.price, priceDecimals(marketId)),
                        quantity: formatUnits(order.remaining, market.base.decimals),
                        replaceOrderId: order.id,
                      });
                      document.getElementById('limit-order')?.scrollIntoView();
                    }
              }
            />
          ) : (
            <>
              <h2>Lệnh mở</h2>
              <p>Chọn tài khoản giao dịch để xem lệnh.</p>
            </>
          )}
        </SpotActivity>
      )}
    </>
  );
}
