'use client';

import {
  DAppKitProvider,
  useCurrentAccount,
  useCurrentClient,
  useCurrentNetwork,
  useDAppKit,
} from '@mysten/dapp-kit-react';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatUnits, parseUnits } from '../lib/amounts';
import { dAppKit } from '../lib/dapp-kit';
import { MARKET } from '../lib/deepbook';
import {
  earnTransactionPrefix as storagePrefix,
  readEarnTransactions as readRecords,
  saveEarnTransaction as saveRecord,
  type EarnTransactionRecord as TxRecord,
  type EarnTransactionStatus as TxStatus,
} from '../lib/earn-transaction-history';
import {
  earnAssets,
  EARN_POOL,
  prepareEarnOperation,
  readEarnSnapshot,
  simulateEarnTransaction,
  type EarnAsset,
  type EarnOperation,
  type EarnSnapshot,
} from '../lib/earn-live';
import styles from './earn-live.module.css';

const GAS_RESERVE = 100_000_000n;
const amountFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 9 });
type Review = {
  transaction: Awaited<ReturnType<typeof prepareEarnOperation>>;
  operation: EarnOperation;
  label: string;
};
type FormOperation =
  | 'supply'
  | 'withdraw-supply'
  | 'deposit-collateral'
  | 'withdraw-collateral'
  | 'borrow-quote'
  | 'repay-quote';
const labels: Record<FormOperation, string> = {
  supply: 'Cung cấp thanh khoản',
  'withdraw-supply': 'Rút thanh khoản',
  'deposit-collateral': 'Nạp ký quỹ',
  'withdraw-collateral': 'Rút ký quỹ',
  'borrow-quote': 'Vay DBUSDC',
  'repay-quote': 'Trả nợ DBUSDC',
};

function loadTransactions(owner: string) {
  try {
    return readRecords(window.localStorage, owner);
  } catch {
    return [];
  }
}

function persistTransaction(record: TxRecord) {
  try {
    return saveRecord(window.localStorage, record);
  } catch {
    return false;
  }
}

function formatAmount(value: string, maximumFractionDigits = 6) {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits }).format(parsed)
    : value;
}

function rejection(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 4001 || error.code === 4001000)
  );
}

export function EarnLive() {
  return (
    <DAppKitProvider dAppKit={dAppKit}>
      <EarnContent />
    </DAppKitProvider>
  );
}

function EarnContent() {
  const account = useCurrentAccount();
  const network = useCurrentNetwork();
  const client = useCurrentClient();
  if (
    network !== 'testnet' ||
    client.network !== 'testnet' ||
    (account && !account.chains.includes('sui:testnet'))
  )
    return <p>Chuyển ví sang Sui Testnet để xem DeepBook Margin.</p>;
  if (!account) return <PublicPools client={client} />;
  return <ConnectedEarn key={account.address} owner={account.address} client={client} />;
}

function PublicPools({ client }: { client: SuiGrpcClient }) {
  const [load, setLoad] = useState<{ data?: EarnSnapshot; error?: string }>({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    void readEarnSnapshot(client).then(
      (data) => {
        if (alive) setLoad({ data });
      },
      (error: unknown) => {
        if (alive)
          setLoad({ error: error instanceof Error ? error.message : 'Không đọc được MarginPool.' });
      },
    );
    return () => {
      alive = false;
    };
  }, [client, retry]);
  if (!load.data)
    return (
      <section className={styles.root}>
        <p role={load.error ? 'alert' : 'status'}>
          {load.error ?? 'Đang đọc MarginPool SUI/DBUSDC từ Testnet…'}
        </p>
        {load.error && (
          <button type="button" onClick={() => setRetry((value) => value + 1)}>
            Thử lại
          </button>
        )}
        <p>Kết nối ví Sui Testnet để xem vị thế cung cấp hoặc MarginManager của bạn.</p>
      </section>
    );
  return (
    <section className={styles.root} aria-label="DeepBook Margin pool trên Testnet">
      <p className={styles.topline}>DeepBook Margin · Sui Testnet · {EARN_POOL}</p>
      {!load.data.enabled && <p role="alert">Pool hiện chưa được bật cho Margin trên Testnet.</p>}
      <PoolMetrics pools={load.data.pools} />
      <p>Kết nối ví Sui Testnet để xem vị thế của bạn hoặc cung cấp, rút và quản lý khoản vay.</p>
      <p className={styles.updated}>
        Số liệu pool đọc lúc{' '}
        {new Date(load.data.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} ·
        nguồn on-chain Testnet
      </p>
    </section>
  );
}

function PoolMetrics({ pools }: { pools: EarnSnapshot['pools'] }) {
  return (
    <section aria-label="Số liệu MarginPool">
      <h2>Pool cho vay</h2>
      <div className={styles.poolGrid}>
        {(['SUI', 'DBUSDC'] as const).map((coin) => {
          const pool = pools[coin];
          return (
            <article className={styles.pool} key={coin}>
              <h3>{coin}</h3>
              <dl>
                <div>
                  <dt>Tổng cung</dt>
                  <dd>
                    {formatAmount(pool.totalSupply)} {coin}
                  </dd>
                </div>
                <div>
                  <dt>Tổng vay</dt>
                  <dd>
                    {formatAmount(pool.totalBorrow)} {coin}
                  </dd>
                </div>
                <div>
                  <dt>Utilization</dt>
                  <dd>{amountFormat.format(pool.utilization * 100)}%</dd>
                </div>
                <div>
                  <dt>Lãi vay APR</dt>
                  <dd>{amountFormat.format(pool.borrowRate * 100)}%</dd>
                </div>
                <div>
                  <dt>Lãi cung cấp APR ước tính</dt>
                  <dd>{amountFormat.format(pool.supplyRate * 100)}%</dd>
                </div>
                <div>
                  <dt>Còn có thể vay</dt>
                  <dd>
                    {formatAmount(pool.borrowableNow)} {coin}
                  </dd>
                </div>
              </dl>
            </article>
          );
        })}
      </div>
      <p className={styles.note}>
        APR cung cấp được tính từ lãi vay, utilization và protocol spread on-chain; lãi thực nhận
        thay đổi khi pool cập nhật trạng thái.
      </p>
    </section>
  );
}

function ConnectedEarn({ owner, client }: { owner: string; client: SuiGrpcClient }) {
  const kit = useDAppKit();
  const [refresh, setRefresh] = useState(0);
  const [load, setLoad] = useState<{ key: string; data?: EarnSnapshot; error?: string }>({
    key: '',
  });
  const [active, setActive] = useState<'supply' | 'margin'>('supply');
  const [capId, setCapId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [operation, setOperation] = useState<FormOperation>('supply');
  const [asset, setAsset] = useState<EarnAsset>('SUI');
  const [quantity, setQuantity] = useState('');
  const [walletBalances, setWalletBalances] = useState<{ SUI: bigint; DBUSDC: bigint }>();
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<TxRecord[]>(() => loadTransactions(owner));
  const [storageAvailable, setStorageAvailable] = useState(true);
  const record = history.at(-1) ?? null;
  const lock = useRef(false);
  const key = `${owner.toLowerCase()}:${refresh}`;
  const snapshot = load.key === key ? load.data : undefined;
  const loading = load.key !== key;
  const manager = snapshot?.managers.find((item) => item.id === managerId) ?? snapshot?.managers[0];
  const selectedCap = snapshot?.supplierCaps.includes(capId)
    ? capId
    : (snapshot?.supplierCaps[0] ?? '');
  const unresolved = history.some((item) =>
    ['awaiting-signature', 'submitted', 'unknown'].includes(item.status),
  );

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== null && !event.key.startsWith(storagePrefix(owner))) return;
      setHistory(loadTransactions(owner));
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [owner]);

  const reload = useCallback(async () => {
    const currentKey = `${owner.toLowerCase()}:${refresh}`;
    setError('');
    try {
      const [data, sui, dbusdc] = await Promise.all([
        readEarnSnapshot(client, owner),
        client.core.getBalance({ owner, coinType: MARKET.base.type }),
        client.core.getBalance({ owner, coinType: MARKET.quote.type }),
      ]);
      setLoad({ key: currentKey, data });
      setWalletBalances({
        SUI: BigInt(sui.balance.balance),
        DBUSDC: BigInt(dbusdc.balance.balance),
      });
      setManagerId((previous) =>
        data.managers.some((item) => item.id === previous)
          ? previous
          : (data.managers[0]?.id ?? ''),
      );
      setCapId((previous) =>
        data.supplierCaps.includes(previous) ? previous : (data.supplierCaps[0] ?? ''),
      );
    } catch (caught) {
      setLoad({
        key: currentKey,
        error: caught instanceof Error ? caught.message : 'Không đọc được DeepBook Margin.',
      });
    }
  }, [client, owner, refresh]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const currentKey = `${owner.toLowerCase()}:${refresh}`;
      try {
        const [data, sui, dbusdc] = await Promise.all([
          readEarnSnapshot(client, owner),
          client.core.getBalance({ owner, coinType: MARKET.base.type }),
          client.core.getBalance({ owner, coinType: MARKET.quote.type }),
        ]);
        if (!alive) return;
        setLoad({ key: currentKey, data });
        setWalletBalances({
          SUI: BigInt(sui.balance.balance),
          DBUSDC: BigInt(dbusdc.balance.balance),
        });
        setManagerId((previous) =>
          data.managers.some((item) => item.id === previous)
            ? previous
            : (data.managers[0]?.id ?? ''),
        );
        setCapId((previous) =>
          data.supplierCaps.includes(previous) ? previous : (data.supplierCaps[0] ?? ''),
        );
      } catch (caught) {
        if (!alive) return;
        setLoad({
          key: currentKey,
          error: caught instanceof Error ? caught.message : 'Không đọc được DeepBook Margin.',
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [client, owner, refresh]);

  function operationObject(
    kind: FormOperation,
    selectedAsset: EarnAsset,
    raw: bigint,
  ): EarnOperation {
    if (kind === 'supply' || kind === 'withdraw-supply') {
      if (!selectedCap) throw new Error('Tạo hoặc chọn SupplierCap trước.');
      return { kind, asset: selectedAsset, supplierCapId: selectedCap, amount: raw };
    }
    if (!manager) throw new Error('Tạo MarginManager cho SUI/DBUSDC trước.');
    if (kind === 'deposit-collateral' || kind === 'withdraw-collateral')
      return { kind, asset: selectedAsset, managerId: manager.id, amount: raw };
    return { kind, managerId: manager.id, amount: raw };
  }

  async function prepare(kind = operation) {
    if (busy || unresolved || lock.current) return;
    setError('');
    setNotice('');
    setReview(undefined);
    try {
      const amount = parseUnits(quantity, earnAssets[asset].decimals);
      const available = walletBalances?.[asset] ?? 0n;
      if (kind === 'supply' || kind === 'deposit-collateral') {
        const reserve = asset === 'SUI' ? GAS_RESERVE : 0n;
        if (amount + reserve > available)
          throw new Error(`Số dư ví ${asset} không đủ, cần giữ lại SUI cho phí giao dịch.`);
      }
      if (kind === 'repay-quote' && amount > (walletBalances?.DBUSDC ?? 0n))
        throw new Error('Số dư DBUSDC trong ví không đủ để trả khoản này.');
      if (kind === 'withdraw-supply' && amount > parseUnits(userSupply, earnAssets[asset].decimals))
        throw new Error('Số lượng vượt vị thế đang cung cấp trong pool.');
      if (kind === 'withdraw-collateral' && manager) {
        const held = parseUnits(
          asset === 'SUI' ? manager.state.baseAsset : manager.state.quoteAsset,
          earnAssets[asset].decimals,
        );
        if (amount > held) throw new Error('Số lượng vượt collateral hiện có trong MarginManager.');
      }
      if (kind === 'repay-quote' && manager) {
        const debt = parseUnits(manager.state.quoteDebt, earnAssets.DBUSDC.decimals);
        if (amount > debt) throw new Error('Số lượng vượt khoản nợ DBUSDC hiện tại.');
      }
      if (
        kind === 'borrow-quote' &&
        activeData &&
        amount > parseUnits(activeData.pools.DBUSDC.borrowableNow, earnAssets.DBUSDC.decimals)
      )
        throw new Error('Số lượng vượt thanh khoản vay hiện tại của MarginPool.');
      if (
        (kind === 'withdraw-supply' || kind === 'withdraw-collateral') &&
        !manager &&
        kind === 'withdraw-collateral'
      )
        throw new Error('Chưa tìm thấy MarginManager.');
      const request = operationObject(kind, asset, amount);
      const transaction = await prepareEarnOperation(client, owner, request);
      await simulateEarnTransaction(client, transaction);
      setReview({ transaction, operation: request, label: labels[kind] });
    } catch (caught) {
      setError(
        caught instanceof Error && !/https?:/.test(caught.message)
          ? caught.message
          : 'Không thể mô phỏng giao dịch Margin. Kiểm tra RPC, nguồn giá Pyth và thử lại.',
      );
    }
  }

  async function prepareCreate(kind: 'create-supplier-cap' | 'create-margin-manager') {
    if (busy || unresolved || lock.current) return;
    setError('');
    setNotice('');
    setReview(undefined);
    try {
      const transaction = await prepareEarnOperation(client, owner, { kind });
      await simulateEarnTransaction(client, transaction);
      setReview({
        transaction,
        operation: { kind },
        label: kind === 'create-supplier-cap' ? 'Tạo SupplierCap' : 'Tạo MarginManager',
      });
    } catch (caught) {
      setError(
        caught instanceof Error && !/https?:/.test(caught.message)
          ? caught.message
          : 'Không mô phỏng được thao tác tạo. Thử lại khi RPC Testnet hoạt động.',
      );
    }
  }

  function save(next: TxRecord) {
    const stamped = { ...next, updatedAt: Date.now() };
    const stored = persistTransaction(stamped);
    if (stored) {
      setHistory(loadTransactions(owner));
      return;
    }
    setStorageAvailable(false);
    setHistory((current) => {
      const key = stamped.digest ?? 'pending';
      const index = current.findIndex((item) => (item.digest ?? 'pending') === key);
      if (index < 0)
        return [...current, stamped].sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0));
      const result = [...current];
      const chainFinal = new Set<TxStatus>(['confirmed', 'failed', 'rejected']);
      if (
        (chainFinal.has(result[index]!.status) || result[index]!.status === 'superseded') &&
        !chainFinal.has(stamped.status)
      )
        return result;
      result[index] = stamped;
      return result;
    });
  }

  async function signReview() {
    if (!review || busy || unresolved || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    let next: TxRecord = {
      owner,
      operation: review.label,
      amount: quantity,
      status: 'awaiting-signature',
    };
    try {
      const current = kit.stores.$connection.get().account;
      if (
        !current ||
        current.address.toLowerCase() !== owner.toLowerCase() ||
        !current.chains.includes('sui:testnet') ||
        kit.stores.$currentNetwork.get() !== 'testnet' ||
        client.network !== 'testnet'
      )
        throw new Error('Ví hoặc mạng đã đổi. Kết nối lại Sui Testnet rồi xem lại giao dịch.');
      try {
        next = { ...next, digest: await review.transaction.getDigest() };
      } catch {
        // Keep an awaiting-signature record even if this SDK cannot calculate a local digest.
      }
      const previous = loadTransactions(owner).find((item) =>
        ['awaiting-signature', 'submitted', 'unknown'].includes(item.status),
      );
      if (previous) {
        setError('Có giao dịch Earn chưa rõ kết quả. Kiểm tra digest hoặc tiếp tục sau cảnh báo.');
        return;
      }
      save(next);
      const result = await kit.signAndExecuteTransaction({
        transaction: review.transaction,
        account: current,
        network: 'testnet',
      });
      const submitted = result.Transaction ?? result.FailedTransaction;
      if (!submitted) throw new Error('Ví không trả về trạng thái giao dịch.');
      if (!next.digest || next.digest !== submitted.digest) {
        save({ ...next, status: 'superseded', operation: `${next.operation} · Digest ban đầu` });
      }
      next = {
        ...next,
        digest: submitted.digest,
        status: result.FailedTransaction ? 'failed' : 'submitted',
      };
      save(next);
      setReview(undefined);
      if (result.FailedTransaction) throw new Error('Giao dịch thất bại on-chain.');
      const confirmed = await client.core.waitForTransaction({
        digest: submitted.digest,
        timeout: 20_000,
      });
      const outcome = confirmed.Transaction ?? confirmed.FailedTransaction;
      if (!outcome || outcome.digest !== submitted.digest)
        throw new Error('Không xác minh được digest.');
      next = { ...next, status: confirmed.FailedTransaction ? 'failed' : 'confirmed' };
      save(next);
      if (confirmed.FailedTransaction) throw new Error('Giao dịch thất bại on-chain.');
      setNotice(`Đã xác nhận ${review.label}. Digest: ${submitted.digest}`);
      setQuantity('');
      setRefresh((value) => value + 1);
    } catch (caught) {
      if (next.status === 'awaiting-signature') {
        next = { ...next, status: rejection(caught) ? 'rejected' : 'unknown' };
        save(next);
      } else if (next.status === 'submitted') {
        next = { ...next, status: 'unknown' };
        save(next);
      }
      setError(
        caught instanceof Error && !/https?:/.test(caught.message)
          ? caught.message
          : 'Chưa xác định được kết quả giao dịch. Kiểm tra digest trước khi gửi lại.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function checkTransaction(target = record) {
    if (!target?.digest || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await client.core.getTransaction({
        digest: target.digest,
        include: { effects: true },
      });
      const outcome = result.Transaction ?? result.FailedTransaction;
      if (!outcome || outcome.digest !== target.digest)
        throw new Error('Không tìm thấy digest trên Testnet.');
      const failed = Boolean(result.FailedTransaction);
      const latest =
        loadTransactions(owner).find((item) => item.digest === target.digest) ?? target;
      if (['confirmed', 'failed', 'rejected'].includes(latest.status)) return;
      const updated = { ...latest, status: failed ? ('failed' as const) : ('confirmed' as const) };
      save(updated);
      if (failed) setError('Giao dịch thất bại on-chain.');
      else {
        setNotice(`Giao dịch đã xác nhận on-chain: ${target.digest}`);
        setRefresh((value) => value + 1);
      }
    } catch {
      const latest =
        loadTransactions(owner).find((item) => item.digest === target.digest) ?? target;
      if (latest.status !== 'superseded') save({ ...latest, status: 'unknown' });
      setError('Chưa tìm thấy xác nhận cho digest này. Chờ Testnet cập nhật rồi kiểm tra lại.');
    } finally {
      setBusy(false);
    }
  }

  const activeData = snapshot;
  const canCreateManager = !!activeData?.enabled && activeData.managers.length === 0;
  const selectedPool = activeData?.pools[asset];
  const userSupply = selectedPool?.userSupplies[selectedCap] ?? '0';
  const formAssetOptions =
    operation === 'borrow-quote' || operation === 'repay-quote'
      ? (['DBUSDC'] as const)
      : (['SUI', 'DBUSDC'] as const);

  if (loading) return <p role="status">Đang đọc MarginPool và tài khoản trên Sui Testnet…</p>;
  if (!activeData)
    return (
      <div className={styles.root}>
        <p role="alert">{load.error ?? 'Không đọc được dữ liệu Earn Testnet.'}</p>
        <button type="button" onClick={() => void reload()}>
          Tải lại
        </button>
      </div>
    );

  return (
    <section className={styles.root} aria-label="DeepBook Margin Earn trên Testnet">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className={styles.topline}>
        <p>DeepBook Margin · Sui Testnet · {activeData.pool}</p>
        <button type="button" onClick={() => setRefresh((value) => value + 1)} disabled={busy}>
          Làm mới dữ liệu
        </button>
      </div>
      {!activeData.enabled && (
        <p role="alert">Pool SUI/DBUSDC hiện không được bật cho Margin trên Testnet.</p>
      )}
      <p className={styles.disclosure}>
        Đây là hoạt động vay và cho vay on-chain trên Testnet. Nợ chịu lãi suất động; tài sản thế
        chấp có thể bị thanh lý nếu tỷ lệ rủi ro xuống dưới ngưỡng của pool. Giá và ngưỡng được đọc
        từ DeepBook/Pyth khi tải hoặc mô phỏng giao dịch.
      </p>

      <PoolMetrics pools={activeData.pools} />

      <div className={styles.tabs} role="group" aria-label="Earn">
        <button
          type="button"
          aria-pressed={active === 'supply'}
          onClick={() => {
            setActive('supply');
            setOperation('supply');
            setReview(undefined);
          }}
        >
          Cung cấp
        </button>
        <button
          type="button"
          aria-pressed={active === 'margin'}
          onClick={() => {
            setActive('margin');
            setOperation('deposit-collateral');
            setReview(undefined);
          }}
        >
          Tài khoản Margin
        </button>
      </div>

      {active === 'supply' ? (
        <section aria-label="Vị thế cung cấp">
          <h2>Vị thế cung cấp</h2>
          {activeData.supplierCaps.length ? (
            <>
              <label className={styles.selector}>
                SupplierCap
                <select value={selectedCap} onChange={(event) => setCapId(event.target.value)}>
                  {activeData.supplierCaps.map((id) => (
                    <option value={id} key={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Số dư theo SupplierCap: SUI{' '}
                {formatAmount(activeData.pools.SUI.userSupplies[selectedCap] ?? '0')} · DBUSDC{' '}
                {formatAmount(activeData.pools.DBUSDC.userSupplies[selectedCap] ?? '0')}
              </p>
            </>
          ) : (
            <p>
              Ví này chưa có SupplierCap. Tạo capability on-chain để cung cấp hoặc rút thanh khoản.
            </p>
          )}
          {!activeData.supplierCaps.length && (
            <button
              type="button"
              disabled={busy || unresolved || !activeData.enabled}
              onClick={() => void prepareCreate('create-supplier-cap')}
            >
              Tạo SupplierCap
            </button>
          )}
          {activeData.supplierCaps.length > 0 && (
            <OperationForm
              operations={['supply', 'withdraw-supply']}
              operation={operation}
              asset={asset}
              quantity={quantity}
              busy={busy || unresolved || !activeData.enabled}
              onOperation={(value) => {
                setOperation(value);
                if (value === 'borrow-quote' || value === 'repay-quote') setAsset('DBUSDC');
                setQuantity('');
                setReview(undefined);
              }}
              onAsset={(value) => {
                setAsset(value);
                setQuantity('');
                setReview(undefined);
              }}
              onQuantity={setQuantity}
              onSubmit={() => void prepare()}
              available={walletBalances?.[asset] ?? 0n}
              userSupply={parseUnits(userSupply, earnAssets[asset].decimals)}
            />
          )}
        </section>
      ) : (
        <section aria-label="Tài khoản Margin">
          <h2>Collateral và khoản vay</h2>
          {manager ? (
            <>
              <label className={styles.selector}>
                MarginManager
                <select
                  value={manager.id}
                  onChange={(event) => {
                    setManagerId(event.target.value);
                    setReview(undefined);
                  }}
                >
                  {activeData.managers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id}
                    </option>
                  ))}
                </select>
              </label>
              <div className={styles.managerGrid}>
                <div>
                  <span>Tài sản SUI</span>
                  <strong>{formatAmount(manager.state.baseAsset)} SUI</strong>
                </div>
                <div>
                  <span>Tài sản DBUSDC</span>
                  <strong>{formatAmount(manager.state.quoteAsset)} DBUSDC</strong>
                </div>
                <div>
                  <span>Nợ SUI</span>
                  <strong>{formatAmount(manager.state.baseDebt)} SUI</strong>
                </div>
                <div>
                  <span>Nợ DBUSDC</span>
                  <strong>{formatAmount(manager.state.quoteDebt)} DBUSDC</strong>
                </div>
                <div
                  data-risk={
                    manager.state.riskRatio <= activeData.risk.liquidation ? 'danger' : undefined
                  }
                >
                  <span>
                    Tỷ lệ rủi ro · thanh lý dưới {amountFormat.format(activeData.risk.liquidation)}
                  </span>
                  <strong>
                    {manager.state.quoteDebt === '0' && manager.state.baseDebt === '0'
                      ? 'Không có nợ'
                      : amountFormat.format(manager.state.riskRatio)}
                  </strong>
                </div>
              </div>
            </>
          ) : (
            <>
              <p>Chưa tìm thấy MarginManager thuộc ví này cho pool SUI/DBUSDC.</p>
              {canCreateManager && (
                <button
                  type="button"
                  disabled={busy || unresolved}
                  onClick={() => void prepareCreate('create-margin-manager')}
                >
                  Tạo MarginManager
                </button>
              )}
            </>
          )}
          {manager && (
            <OperationForm
              operations={[
                'deposit-collateral',
                'withdraw-collateral',
                'borrow-quote',
                'repay-quote',
              ]}
              operation={operation}
              asset={asset}
              quantity={quantity}
              busy={busy || unresolved || !activeData.enabled}
              onOperation={(value) => {
                setOperation(value);
                if (value === 'borrow-quote' || value === 'repay-quote') setAsset('DBUSDC');
                setQuantity('');
                setReview(undefined);
              }}
              onAsset={(value) => {
                setAsset(value);
                setQuantity('');
                setReview(undefined);
              }}
              onQuantity={setQuantity}
              onSubmit={() => void prepare()}
              available={walletBalances?.[asset] ?? 0n}
              userSupply={0n}
              assetOptions={formAssetOptions}
            />
          )}
          <p className={styles.note}>
            DeepBook kiểm tra trực tiếp min borrow, ngưỡng rủi ro và giá Pyth khi giao dịch được mô
            phỏng và thực thi. Hãy trả nợ trước khi rút collateral có thể ảnh hưởng tới tỷ lệ an
            toàn.
          </p>
        </section>
      )}

      {review && (
        <section className={styles.review} aria-label="Xem lại giao dịch Earn">
          <h2>Xem lại · {review.label}</h2>
          <p>Pool {EARN_POOL} · Sui Testnet</p>
          {'amount' in review.operation && (
            <p>
              Số lượng:{' '}
              {formatUnits(
                review.operation.amount,
                earnAssets['asset' in review.operation ? review.operation.asset : 'DBUSDC']
                  .decimals,
              )}{' '}
              {'asset' in review.operation ? review.operation.asset : 'DBUSDC'}
            </p>
          )}
          <p>
            Giao dịch đã mô phỏng. Ví sẽ yêu cầu chữ ký để gửi lên Sui; quy tắc rủi ro của protocol
            vẫn được thực thi on-chain.
          </p>
          <button type="button" disabled={busy} onClick={() => void signReview()}>
            {busy ? 'Đang chờ ví…' : 'Ký và gửi giao dịch'}
          </button>
          <button type="button" disabled={busy} onClick={() => setReview(undefined)}>
            Hủy
          </button>
        </section>
      )}

      {record && (
        <section className={styles.transaction} aria-live="polite">
          <p>
            {record.operation}:{' '}
            {record.status === 'awaiting-signature'
              ? 'Chờ chữ ký ví'
              : record.status === 'submitted'
                ? 'Đã gửi, chờ xác nhận'
                : record.status === 'confirmed'
                  ? 'Đã xác nhận on-chain'
                  : record.status === 'failed'
                    ? 'Thất bại on-chain'
                    : record.status === 'rejected'
                      ? 'Đã từ chối ký'
                      : record.status === 'superseded'
                        ? 'Đã tiếp tục sau cảnh báo; giao dịch cũ vẫn có thể hoàn tất.'
                        : 'Chưa xác định kết quả'}
          </p>
          {record.digest && <code>{record.digest}</code>}
          {['awaiting-signature', 'submitted', 'unknown', 'superseded'].includes(record.status) &&
            record.digest && (
              <button type="button" disabled={busy} onClick={() => void checkTransaction()}>
                Kiểm tra digest
              </button>
            )}
          {['awaiting-signature', 'unknown'].includes(record.status) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    'Giao dịch cũ vẫn có thể hoàn tất trên Sui. Chỉ tiếp tục nếu bạn chấp nhận nguy cơ gửi trùng. Bản ghi hiện tại sẽ được giữ trong lịch sử.',
                  )
                )
                  save({ ...record, status: 'superseded' });
              }}
            >
              Tiếp tục dù có nguy cơ gửi trùng
            </button>
          )}
          {!storageAvailable && (
            <p role="alert">
              Bộ nhớ trình duyệt không khả dụng. Digest có thể không còn sau khi tải lại.
            </p>
          )}
          <details>
            <summary>Lịch sử giao dịch Earn · {history.length}</summary>
            <ul>
              {[...history].reverse().map((item, index) => (
                <li key={`${item.digest ?? 'pending'}:${index}`}>
                  {item.operation} · {item.amount} · {item.status} ·{' '}
                  {item.digest ? (
                    <a
                      href={`https://suiscan.xyz/testnet/tx/${item.digest}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.digest}
                    </a>
                  ) : (
                    'Chưa có digest'
                  )}
                  {['unknown', 'submitted', 'awaiting-signature', 'superseded'].includes(
                    item.status,
                  ) &&
                    item.digest && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void checkTransaction(item)}
                      >
                        Kiểm tra
                      </button>
                    )}
                  {['unknown', 'awaiting-signature'].includes(item.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Giao dịch cũ vẫn có thể hoàn tất trên Sui. Chỉ tiếp tục nếu bạn chấp nhận nguy cơ gửi trùng. Bản ghi hiện tại sẽ được giữ trong lịch sử.',
                          )
                        )
                          save({ ...item, status: 'superseded' });
                      }}
                    >
                      Tiếp tục
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <p className={styles.updated}>
        Số liệu pool đọc lúc{' '}
        {new Date(activeData.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} ·
        nguồn on-chain Testnet
      </p>
    </section>
  );
}

function OperationForm({
  operations,
  operation,
  asset,
  quantity,
  busy,
  onOperation,
  onAsset,
  onQuantity,
  onSubmit,
  available,
  userSupply,
  assetOptions = ['SUI', 'DBUSDC'],
}: {
  operations: FormOperation[];
  operation: FormOperation;
  asset: EarnAsset;
  quantity: string;
  busy: boolean;
  onOperation: (value: FormOperation) => void;
  onAsset: (value: EarnAsset) => void;
  onQuantity: (value: string) => void;
  onSubmit: () => void;
  available: bigint;
  userSupply: bigint;
  assetOptions?: readonly EarnAsset[];
}) {
  const coinOptions =
    operations.includes('borrow-quote') && operations.length === 1
      ? (['DBUSDC'] as const)
      : assetOptions;
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label>
        Thao tác
        <select
          value={operation}
          onChange={(event) => onOperation(event.target.value as FormOperation)}
        >
          {operations.map((value) => (
            <option value={value} key={value}>
              {labels[value]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tài sản
        <select value={asset} onChange={(event) => onAsset(event.target.value as EarnAsset)}>
          {coinOptions.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <label>
        Số lượng
        <input
          value={quantity}
          onChange={(event) => onQuantity(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          placeholder={`0,00 ${asset}`}
        />
      </label>
      <p className={styles.available}>
        Khả dụng trong ví: {formatAmount(formatUnits(available, earnAssets[asset].decimals))}{' '}
        {asset}
        {asset === 'SUI' && ' · cần giữ SUI làm phí gas'}
        {operation === 'withdraw-supply' &&
          ` · đang cung cấp: ${formatAmount(formatUnits(userSupply, earnAssets[asset].decimals))} ${asset}`}
      </p>
      <button type="submit" disabled={busy || !quantity}>
        Xem lại giao dịch
      </button>
    </form>
  );
}
