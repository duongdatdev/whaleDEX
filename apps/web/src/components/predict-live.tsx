'use client';

import type { MintPlan } from '@mysten/deepbook-v3/predict';
import { snapStrike } from '@mysten/deepbook-v3/predict';
import { useCurrentAccount, useCurrentClient, useCurrentNetwork } from '@mysten/dapp-kit-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PredictBoard } from '../lib/predict-live';
import { createPredictClient, loadPredictBoards, parsePredictAmount } from '../lib/predict-live';
import { dAppKit } from '../lib/dapp-kit';
import styles from './predict-live.module.css';

const money = (value: number) =>
  value.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 6 });

function expiry(value: bigint) {
  return new Date(Number(value)).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function shortId(value: string) {
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function isNotFound(error: unknown) {
  return (
    typeof error === 'object' && error !== null && 'code' in error && error.code === 'NOT_FOUND'
  );
}

type PredictClientInstance = ReturnType<typeof createPredictClient>;
type Plan = {
  owner: string;
  market: PredictBoard;
  side: 'up' | 'down';
  strike: number;
  amount: string;
  threshold: string;
  value: MintPlan;
};
type SavedQueueOrder = {
  marketId: string;
  expiryMs: string;
  side: 'up' | 'down';
  strike: number;
  recordId: string;
};
type FundingReview = {
  owner: string;
  action: 'deposit' | 'withdraw';
  amount: number;
  createAccount: boolean;
  transaction: Awaited<ReturnType<PredictClientInstance['tx']['deposit']>>;
  gasEstimate: bigint;
  gasPaymentMocked: boolean;
};
type FundingPending = { owner: string; digest: string; action: FundingReview['action'] };

function orderStorageKey(owner: string) {
  return `whaledex.predict.queue.v1:${owner.toLowerCase()}`;
}
function readSavedOrders(owner?: string): SavedQueueOrder[] {
  if (!owner || typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(orderStorageKey(owner)) ?? '[]');
    return Array.isArray(value)
      ? value.filter(
          (item): item is SavedQueueOrder =>
            !!item &&
            typeof item === 'object' &&
            'marketId' in item &&
            typeof item.marketId === 'string' &&
            'expiryMs' in item &&
            typeof item.expiryMs === 'string' &&
            'side' in item &&
            (item.side === 'up' || item.side === 'down') &&
            'strike' in item &&
            typeof item.strike === 'number' &&
            'recordId' in item &&
            typeof item.recordId === 'string',
        )
      : [];
  } catch {
    return [];
  }
}

export function PredictLive({ description }: { description?: string }) {
  const account = useCurrentAccount({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  const suiClient = useCurrentClient({ dAppKit });
  const client = useMemo(() => createPredictClient(suiClient), [suiClient]);
  const owner = account?.address;
  const connectedToTestnet =
    !!account && network === 'testnet' && account.chains.includes('sui:testnet');

  const [boards, setBoards] = useState<PredictBoard[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [accountBalance, setAccountBalance] = useState<number | null>();
  const [walletBalance, setWalletBalance] = useState<number>();
  const [positions, setPositions] = useState<Array<{ marketId: string; orderId: bigint }>>([]);
  const [savedOrders, setSavedOrders] = useState<SavedQueueOrder[]>([]);
  const [queueStatus, setQueueStatus] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [spend, setSpend] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [thresholds, setThresholds] = useState<Record<string, string>>({});
  const [side, setSide] = useState<'up' | 'down'>('up');
  const [plan, setPlan] = useState<Plan>();
  const [fundingReview, setFundingReview] = useState<FundingReview>();
  const [fundingPending, setFundingPending] = useState<FundingPending>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [digest, setDigest] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const selected = boards.find((board) => board.id === selectedId) ?? boards[0];
  const threshold = selected ? (thresholds[selected.id] ?? String(selected.referencePrice)) : '';
  const activePlan =
    plan &&
    plan.owner === owner &&
    plan.market.id === selected?.id &&
    plan.side === side &&
    plan.amount === spend &&
    plan.threshold === threshold
      ? plan
      : undefined;
  const parsedDeposit = parsePredictAmount(depositAmount);
  const parsedWithdraw = parsePredictAmount(withdrawAmount);
  const parsedSpend = parsePredictAmount(spend);
  const parsedThreshold = parsePredictAmount(threshold);
  const hasAccount = accountBalance !== undefined && accountBalance !== null;

  const refresh = useCallback(() => {
    setRefreshing(true);
    setLoadError('');
    setRefreshTick((value) => value + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const read = async (predictClient: PredictClientInstance) => {
      const nextBoards = await loadPredictBoards(predictClient);
      if (!active) return;
      setBoards(nextBoards);
      setSelectedId((current) =>
        nextBoards.some((board) => board.id === current) ? current : (nextBoards[0]?.id ?? ''),
      );
      if (owner && connectedToTestnet) {
        const [balance, wallet] = await Promise.all([
          predictClient.read.balance(owner).catch((error: unknown) => {
            if (isNotFound(error)) return null;
            throw error;
          }),
          suiClient.core.getBalance({ owner, coinType: predictClient.cfg.quoteCoinType }),
        ]);
        const nextPositions = balance === null ? [] : await predictClient.read.positions(owner);
        const recovered = readSavedOrders(owner);
        const statuses = await Promise.all(
          recovered.map(async (order) => {
            const descriptor = {
              underlying: 'BTC',
              expiryMs: BigInt(order.expiryMs),
              marketId: order.marketId,
              side: order.side,
              strike: order.strike,
            } as const;
            try {
              const view = await predictClient.read.order(descriptor, BigInt(order.recordId));
              if (view) return [order.recordId, view.view.state] as const;
              const settlement = await predictClient.read.settlement(descriptor);
              return [
                order.recordId,
                settlement.settled
                  ? `settled · ${settlement.settlementPrice === null ? 'price unavailable' : `$${money(settlement.settlementPrice)}`}`
                  : 'not found yet',
              ] as const;
            } catch {
              return [order.recordId, 'read failed'] as const;
            }
          }),
        );
        if (!active) return;
        setAccountBalance(balance);
        setWalletBalance(Number(wallet.balance.balance) / 1_000_000);
        setPositions(nextPositions);
        setSavedOrders(recovered);
        setQueueStatus(Object.fromEntries(statuses));
      } else {
        setAccountBalance(undefined);
        setWalletBalance(undefined);
        setPositions([]);
        setSavedOrders([]);
        setQueueStatus({});
      }
    };

    void read(client)
      .catch(() => {
        if (active) setLoadError('Không đọc được thị trường Predict từ Sui Testnet.');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      active = false;
    };
  }, [client, suiClient, owner, connectedToTestnet, refreshTick]);

  useEffect(() => {
    const timer = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function prepareFunding(action: FundingReview['action']) {
    const amount = action === 'deposit' ? parsedDeposit : parsedWithdraw;
    if (!owner || !account || !connectedToTestnet || !amount || busy) return;
    if (fundingPending) {
      setActionError(
        'Kiểm tra digest của giao dịch trước khi bắt đầu giao dịch nạp hoặc rút khác.',
      );
      return;
    }
    if (action === 'deposit' && (walletBalance === undefined || amount > walletBalance)) {
      setActionError('Số dư ví DUSDC không đủ để nạp số tiền này.');
      return;
    }
    if (
      action === 'withdraw' &&
      (accountBalance === null || accountBalance === undefined || amount > accountBalance)
    ) {
      setActionError('Số dư DUSDC trong tài khoản Predict không đủ để rút.');
      return;
    }
    setBusy(true);
    setActionError('');
    setNotice('');
    setFundingReview(undefined);
    try {
      const transaction =
        action === 'deposit'
          ? client.tx.deposit(owner, amount, { create: accountBalance === null })
          : await client.tx.withdraw(owner, amount);
      transaction.setSender(owner);
      const simulated = await suiClient.core.simulateTransaction({
        transaction,
        include: { effects: true },
      });
      const effects = simulated.Transaction?.effects;
      if (simulated.FailedTransaction || !effects?.status.success) {
        throw new Error(
          simulated.FailedTransaction?.status.error?.message ??
            effects?.status.error?.message ??
            'Mô phỏng giao dịch thất bại.',
        );
      }
      const gas = effects.gasUsed;
      const estimatedGas =
        BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate);
      const gasEstimate = estimatedGas > 0n ? estimatedGas : 0n;
      const sui = await suiClient.core.getBalance({ owner, coinType: '0x2::sui::SUI' });
      const suiAvailable = BigInt(sui.balance.balance);
      if (suiAvailable < gasEstimate) {
        throw new Error(`Số dư SUI thấp hơn phí mô phỏng ${money(Number(gasEstimate) / 1e9)} SUI.`);
      }
      setFundingReview({
        owner,
        action,
        amount,
        createAccount: action === 'deposit' && accountBalance === null,
        transaction,
        gasEstimate,
        gasPaymentMocked: simulated.gasPaymentMocked,
      });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Không thể mô phỏng giao dịch DUSDC.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function signFunding() {
    if (!fundingReview || !owner || !account || busy) return;
    const current = dAppKit.stores.$connection.get().account;
    if (
      !current ||
      current.address.toLowerCase() !== fundingReview.owner.toLowerCase() ||
      owner.toLowerCase() !== fundingReview.owner.toLowerCase() ||
      !current.chains.includes('sui:testnet') ||
      dAppKit.stores.$currentNetwork.get() !== 'testnet' ||
      network !== 'testnet' ||
      !account.chains.includes('sui:testnet') ||
      !connectedToTestnet
    ) {
      setFundingReview(undefined);
      setActionError('Ví hoặc mạng đã đổi. Kết nối lại Sui Testnet rồi mô phỏng giao dịch mới.');
      return;
    }
    setBusy(true);
    setActionError('');
    setNotice('');
    setDigest('');
    let submitted = false;
    let failedOnChain = false;
    let signAttempted = false;
    try {
      signAttempted = true;
      const result = await dAppKit.signAndExecuteTransaction({
        transaction: fundingReview.transaction,
        account: current,
        network: 'testnet',
      });
      if (result.FailedTransaction) {
        failedOnChain = true;
        throw new Error(
          result.FailedTransaction.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
      }
      if (!result.Transaction)
        throw new Error('Ví không trả về digest; trạng thái giao dịch chưa xác định.');
      const submittedDigest = result.Transaction.digest;
      submitted = true;
      setDigest(submittedDigest);
      setFundingPending({
        owner: fundingReview.owner,
        digest: submittedDigest,
        action: fundingReview.action,
      });
      setFundingReview(undefined);
      await suiClient.core.waitForTransaction({ digest: submittedDigest, timeout: 20_000 });
      const confirmed = await suiClient.core.getTransaction({
        digest: submittedDigest,
        include: { effects: true },
      });
      if (confirmed.FailedTransaction) {
        failedOnChain = true;
        throw new Error(
          confirmed.FailedTransaction.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
      }
      if (!confirmed.Transaction?.effects)
        throw new Error('Chưa có effects để xác nhận giao dịch.');
      if (!confirmed.Transaction.effects.status.success) {
        failedOnChain = true;
        throw new Error(
          confirmed.Transaction.effects.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
      }
      setFundingPending(undefined);
      setNotice(
        fundingReview.action === 'deposit'
          ? 'Sui đã xác nhận giao dịch nạp DUSDC.'
          : 'Sui đã xác nhận giao dịch rút DUSDC về ví.',
      );
      if (fundingReview.action === 'deposit') setDepositAmount('');
      else setWithdrawAmount('');
      refresh();
    } catch (error) {
      const rejected =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error.code === 4001 || error.code === 4001000);
      const uncertain = submitted || (signAttempted && !rejected && !failedOnChain);
      if (failedOnChain) setFundingPending(undefined);
      if (!submitted) setFundingPending(undefined);
      setActionError(
        uncertain
          ? 'Chưa xác định được kết quả giao dịch. Không gửi lại trước khi kiểm tra digest trên chain.'
          : error instanceof Error
            ? error.message
            : 'Không thể gửi giao dịch DUSDC.',
      );
      if (rejected) setNotice('Bạn đã hủy yêu cầu ký giao dịch.');
      else if (failedOnChain) setNotice('Giao dịch thất bại on-chain.');
      else if (fundingReview.action === 'deposit') setNotice('Trạng thái nạp chưa được xác nhận.');
      else setNotice('Trạng thái rút chưa được xác nhận.');
    } finally {
      setBusy(false);
    }
  }

  async function checkFundingStatus() {
    if (!fundingPending || busy) return;
    setBusy(true);
    setActionError('');
    try {
      const result = await suiClient.core.getTransaction({
        digest: fundingPending.digest,
        include: { effects: true },
      });
      if (result.FailedTransaction) {
        setFundingPending(undefined);
        setActionError(
          result.FailedTransaction.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
        return;
      }
      if (!result.Transaction?.effects)
        throw new Error('Chưa tìm thấy effects xác nhận trên chain.');
      if (!result.Transaction.effects.status.success) {
        setFundingPending(undefined);
        setActionError(
          result.Transaction.effects.status.error?.message ?? 'Giao dịch thất bại on-chain.',
        );
        return;
      }
      const completed = fundingPending;
      setFundingPending(undefined);
      setActionError('');
      setNotice(
        completed.action === 'deposit'
          ? 'Sui đã xác nhận giao dịch nạp DUSDC.'
          : 'Sui đã xác nhận giao dịch rút DUSDC về ví.',
      );
      refresh();
    } catch {
      setActionError(
        'Digest chưa có xác nhận trên chain. Hãy chờ rồi kiểm tra lại; không gửi giao dịch mới.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function deposit() {
    if (!owner || !account || !connectedToTestnet || !parsedDeposit || busy) return;
    await prepareFunding('deposit');
  }

  async function withdraw() {
    if (!owner || !account || !connectedToTestnet || !parsedWithdraw || !hasAccount || busy) return;
    await prepareFunding('withdraw');
  }

  async function reviewOrder() {
    if (
      !owner ||
      !connectedToTestnet ||
      !selected ||
      !parsedSpend ||
      !hasAccount ||
      !parsedThreshold ||
      busy
    )
      return;
    setBusy(true);
    setActionError('');
    setNotice('');
    setPlan(undefined);
    setDigest('');
    try {
      const strike = snapStrike(parsedThreshold, selected.admissionTickSize);
      const market = {
        underlying: 'BTC',
        expiryMs: selected.expiryMs,
        marketId: selected.id,
        side,
        strike,
      };
      const value = await client.read.planMint(owner, market, {
        amount: parsedSpend,
        slippageCents: 5,
      });
      setPlan({ owner, market: selected, side, strike, amount: spend, threshold, value });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không tạo được bản xem lại lệnh.');
    } finally {
      setBusy(false);
    }
  }

  async function submitOrder() {
    if (!owner || !account || !connectedToTestnet || !activePlan || busy) return;
    if (!activePlan.value.accepting) {
      setActionError('Lệnh hiện không qua được kiểm tra của thị trường. Hãy tải lại báo giá.');
      return;
    }
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const descriptor = {
        underlying: 'BTC',
        expiryMs: activePlan.market.expiryMs,
        marketId: activePlan.market.id,
        side: activePlan.side,
        strike: activePlan.strike,
      };
      const queued = await client.tx.enqueuePlan(owner, descriptor, activePlan.value);
      const result = await dAppKit.signAndExecuteTransaction({
        transaction: queued.transaction,
        account,
        network: 'testnet',
      });
      if (result.FailedTransaction) {
        throw new Error(result.FailedTransaction.status.error?.message ?? 'Giao dịch bị từ chối.');
      }
      const receipt = await suiClient.core.getTransaction({
        digest: result.Transaction.digest,
        include: { events: true },
      });
      if (!receipt.Transaction)
        throw new Error(
          'Không đọc được receipt để khôi phục mã lệnh; hãy tải lại trang và kiểm tra giao dịch trên explorer.',
        );
      const { recordId } = client.decode.enqueue(receipt.Transaction);
      const saved: SavedQueueOrder = {
        marketId: activePlan.market.id,
        expiryMs: activePlan.market.expiryMs.toString(),
        side: activePlan.side,
        strike: activePlan.strike,
        recordId: recordId.toString(),
      };
      const allOrders = [
        ...readSavedOrders(owner).filter((order) => order.recordId !== saved.recordId),
        saved,
      ];
      window.localStorage.setItem(orderStorageKey(owner), JSON.stringify(allOrders));
      setSavedOrders(allOrders);
      setDigest(result.Transaction.digest);
      setNotice(
        'Lệnh đã được Sui xác nhận và xếp hàng. Bộ xử lý sẽ khớp theo giá Pyth tại thời điểm lệnh hoặc hoàn tiền; trạng thái khớp chưa được giả định.',
      );
      setPlan(undefined);
      refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không gửi được lệnh lên Sui.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.intro}>
        <div>
          <p className={styles.eyebrow}>DEEPBOOK PREDICT · SUI TESTNET</p>
          <h2>Dự đoán giá BTC</h2>
          <p>
            {description ??
              'Thị trường và xác suất được đọc trực tiếp từ DeepBook Predict trên Sui Testnet.'}
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading || refreshing}>
          {refreshing ? 'Đang cập nhật…' : 'Làm mới dữ liệu'}
        </button>
      </section>

      {loadError && (
        <div className={styles.alert} role="alert">
          <span>{loadError}</span>
          <button type="button" onClick={refresh}>
            Tải lại thị trường
          </button>
        </div>
      )}

      {loading ? (
        <p role="status">Đang đọc thị trường, giá và trạng thái on-chain…</p>
      ) : boards.length === 0 ? (
        <p role="status">
          Chưa có thị trường BTC có thể giao dịch. Bảng mới cần giá tham chiếu và đủ thời gian trước
          khi hết hạn.
        </p>
      ) : (
        <div className={styles.layout}>
          <section className={styles.marketPanel} aria-labelledby="predict-market-heading">
            <div className={styles.panelHeading}>
              <div>
                <h3 id="predict-market-heading">Thị trường đang mở</h3>
                <p>Giá tham chiếu và xác suất từ mô phỏng giao dịch on-chain.</p>
              </div>
              <span className={styles.count}>{boards.length} bảng</span>
            </div>
            <div className={styles.marketList}>
              {boards.map((board) => (
                <button
                  className={`${styles.marketRow} ${selected?.id === board.id ? styles.selected : ''}`}
                  key={board.id}
                  type="button"
                  aria-pressed={selected?.id === board.id}
                  onClick={() => setSelectedId(board.id)}
                >
                  <span className={styles.marketName}>
                    <strong>BTC · {expiry(board.expiryMs)}</strong>
                    <small>{shortId(board.id)}</small>
                  </span>
                  <span className={styles.marketPrice}>
                    <strong>${money(board.referencePrice)}</strong>
                    <small>Giá tham chiếu</small>
                  </span>
                  <span className={styles.marketOdds}>
                    <strong>{(board.up * 100).toFixed(1)}%</strong>
                    <small>Có</small>
                  </span>
                </button>
              ))}
            </div>
            <p className={styles.note}>
              Dữ liệu đọc từ full node Testnet; không dùng dịch vụ indexer Predict đời cũ.
            </p>
          </section>

          {selected && (
            <section className={styles.tradePanel} aria-labelledby="predict-ticket-heading">
              <div className={styles.panelHeading}>
                <div>
                  <h3 id="predict-ticket-heading">Phiếu dự đoán</h3>
                  <p>
                    BTC tại mốc ${money(selected.referencePrice)} · hết hạn{' '}
                    {expiry(selected.expiryMs)}
                  </p>
                </div>
                <span className={styles.live}>● Đang mở</span>
              </div>

              <div className={styles.probabilities}>
                <div>
                  <span>Có · tham chiếu tại mốc neo</span>
                  <strong>{(selected.up * 100).toFixed(2)}%</strong>
                </div>
                <div>
                  <span>Không · tham chiếu tại mốc neo</span>
                  <strong>{(selected.down * 100).toFixed(2)}%</strong>
                </div>
              </div>

              <div className={styles.accountBox}>
                <div>
                  <strong>Tài khoản Predict</strong>
                  <span>
                    {!connectedToTestnet
                      ? 'Kết nối ví Sui Testnet ở thanh trên để xem số dư và giao dịch.'
                      : accountBalance === undefined
                        ? 'Đang đọc tài khoản…'
                        : accountBalance === null
                          ? 'Chưa tạo tài khoản. Nạp DUSDC sẽ tạo tài khoản và nạp trong một giao dịch.'
                          : `${money(accountBalance)} DUSDC khả dụng · ${positions.length} vị thế mở`}
                  </span>
                </div>
                {connectedToTestnet && hasAccount && (
                  <small>
                    Ví: {walletBalance === undefined ? '—' : `${money(walletBalance)} DUSDC`}
                  </small>
                )}
              </div>

              {connectedToTestnet && (
                <>
                  <form
                    className={styles.depositForm}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void deposit();
                    }}
                  >
                    <label htmlFor="predict-deposit">
                      {hasAccount ? 'Nạp DUSDC vào Predict' : 'Nạp DUSDC và tạo tài khoản'}
                    </label>
                    <div className={styles.inputRow}>
                      <input
                        id="predict-deposit"
                        inputMode="decimal"
                        autoComplete="off"
                        value={depositAmount}
                        onChange={(event) => {
                          setFundingReview(undefined);
                          setDepositAmount(event.target.value);
                        }}
                        placeholder="0.00"
                      />
                      <span>DUSDC</span>
                      <button
                        disabled={
                          !parsedDeposit || busy || walletBalance === undefined || !!fundingPending
                        }
                      >
                        {busy
                          ? 'Đang mô phỏng…'
                          : hasAccount
                            ? 'Xem lại nạp DUSDC'
                            : 'Xem lại tạo tài khoản và nạp'}
                      </button>
                    </div>
                    <small>
                      Ví đang có{' '}
                      {walletBalance === undefined ? '—' : `${money(walletBalance)} DUSDC`}
                    </small>
                  </form>

                  {hasAccount && accountBalance !== null && (
                    <form
                      className={styles.depositForm}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void withdraw();
                      }}
                    >
                      <label htmlFor="predict-withdraw">Rút DUSDC về ví</label>
                      <div className={styles.inputRow}>
                        <input
                          id="predict-withdraw"
                          inputMode="decimal"
                          autoComplete="off"
                          value={withdrawAmount}
                          onChange={(event) => {
                            setFundingReview(undefined);
                            setWithdrawAmount(event.target.value);
                          }}
                          placeholder="0.00"
                        />
                        <span>DUSDC</span>
                        <button disabled={!parsedWithdraw || busy || !!fundingPending}>
                          {busy ? 'Đang mô phỏng…' : 'Xem lại rút DUSDC'}
                        </button>
                      </div>
                    </form>
                  )}

                  {hasAccount && (
                    <form
                      className={styles.orderForm}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void reviewOrder();
                      }}
                    >
                      <fieldset>
                        <legend>Dự đoán hướng giá</legend>
                        <div className={styles.sideButtons}>
                          <button
                            type="button"
                            aria-pressed={side === 'up'}
                            onClick={() => setSide('up')}
                          >
                            Có
                          </button>
                          <button
                            type="button"
                            aria-pressed={side === 'down'}
                            onClick={() => setSide('down')}
                          >
                            Không
                          </button>
                        </div>
                      </fieldset>
                      <label htmlFor="predict-threshold">Mốc giá BTC khi quyết toán</label>
                      <div className={styles.inputRow}>
                        <span>$</span>
                        <input
                          id="predict-threshold"
                          inputMode="decimal"
                          autoComplete="off"
                          value={threshold}
                          onChange={(event) =>
                            setThresholds((current) => ({
                              ...current,
                              [selected.id]: event.target.value,
                            }))
                          }
                          placeholder={String(selected.referencePrice)}
                        />
                      </div>
                      <small>
                        Mốc được làm tròn theo bước {money(selected.admissionTickSize)} USD của thị
                        trường.
                      </small>
                      <label htmlFor="predict-spend">Ngân sách tối đa</label>
                      <div className={styles.inputRow}>
                        <input
                          id="predict-spend"
                          inputMode="decimal"
                          autoComplete="off"
                          value={spend}
                          onChange={(event) => setSpend(event.target.value)}
                          placeholder="0.00"
                        />
                        <span>DUSDC</span>
                      </div>
                      <button
                        className={styles.primary}
                        disabled={!parsedSpend || !parsedThreshold || busy}
                      >
                        {busy ? 'Đang tính…' : 'Xem lại lệnh'}
                      </button>
                    </form>
                  )}
                </>
              )}

              {fundingReview &&
                fundingReview.owner.toLowerCase() === owner?.toLowerCase() &&
                connectedToTestnet && (
                  <section className={styles.review} aria-label="Xem lại giao dịch DUSDC">
                    <h4>
                      Xem lại {fundingReview.action === 'deposit' ? 'nạp DUSDC' : 'rút DUSDC'}
                    </h4>
                    <dl>
                      <div>
                        <dt>Số tiền</dt>
                        <dd>{money(fundingReview.amount)} DUSDC</dd>
                      </div>
                      <div>
                        <dt>Hướng</dt>
                        <dd>
                          {fundingReview.action === 'deposit'
                            ? 'Ví → tài khoản Predict'
                            : 'Tài khoản Predict → ví'}
                        </dd>
                      </div>
                      {fundingReview.createAccount && (
                        <div>
                          <dt>Tài khoản</dt>
                          <dd>Tạo mới trong giao dịch</dd>
                        </div>
                      )}
                      <div>
                        <dt>Phí SUI mô phỏng</dt>
                        <dd>≈ {money(Number(fundingReview.gasEstimate) / 1e9)} SUI</dd>
                      </div>
                    </dl>
                    {fundingReview.gasPaymentMocked && (
                      <p>Full node dùng gas mô phỏng; số phí thực tế có thể thay đổi khi gửi.</p>
                    )}
                    <p>
                      Kiểm tra số tiền và mạng Sui Testnet. Chỉ tiếp tục nếu bạn muốn mở ví để ký.
                    </p>
                    <button
                      className={styles.primary}
                      type="button"
                      disabled={busy}
                      onClick={() => void signFunding()}
                    >
                      {busy ? 'Đang xử lý…' : 'Tiếp tục tới ví ký'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setFundingReview(undefined)}
                    >
                      Hủy
                    </button>
                  </section>
                )}

              {fundingPending && fundingPending.owner.toLowerCase() === owner?.toLowerCase() && (
                <section className={styles.review} aria-label="Kiểm tra giao dịch DUSDC">
                  <h4>Giao dịch đang chờ xác nhận</h4>
                  <p>
                    Chưa khẳng định giao dịch thành công. Hãy kiểm tra digest trên chain trước khi
                    gửi giao dịch khác.
                  </p>
                  <p>
                    <a
                      href={`https://suiscan.xyz/testnet/tx/${fundingPending.digest}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Mở digest {shortId(fundingPending.digest)}
                    </a>
                  </p>
                  <button type="button" disabled={busy} onClick={() => void checkFundingStatus()}>
                    {busy ? 'Đang kiểm tra…' : 'Kiểm tra trạng thái on-chain'}
                  </button>
                </section>
              )}

              {activePlan && (
                <section className={styles.review} aria-label="Xem lại lệnh">
                  <h4>Xem lại lệnh {activePlan.side === 'up' ? 'Có' : 'Không'}</h4>
                  <dl>
                    <div>
                      <dt>Mốc quyết toán</dt>
                      <dd>${money(activePlan.strike)}</dd>
                    </div>
                    <div>
                      <dt>Ngân sách khóa tối đa</dt>
                      <dd>{money(activePlan.value.totalDebit)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Chi phí ước tính</dt>
                      <dd>{money(activePlan.value.expectedDebit)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Khoản chi tối đa</dt>
                      <dd>{money(activePlan.value.budget)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Mệnh giá dự kiến</dt>
                      <dd>{money(activePlan.value.potentialPayout)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Mệnh giá tối thiểu</dt>
                      <dd>{money(activePlan.value.minPayout)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Phí xếp lệnh</dt>
                      <dd>{money(activePlan.value.orderFee)} DUSDC</dd>
                    </div>
                    <div>
                      <dt>Độ trượt giá</dt>
                      <dd>{activePlan.value.slippage.cents}¢/hợp đồng</dd>
                    </div>
                  </dl>
                  <p>
                    Lệnh được đưa vào hàng chờ, định giá theo Pyth sau khi gửi. Lệnh có thể được
                    khớp hoặc hoàn tiền; đây chưa phải xác nhận khớp.
                  </p>
                  {!activePlan.value.accepting && (
                    <p role="status">
                      Thị trường chưa nhận lệnh:{' '}
                      {activePlan.value.refusal ?? 'kiểm tra on-chain không đạt'}.
                    </p>
                  )}
                  <button
                    className={styles.primary}
                    type="button"
                    disabled={!activePlan.value.accepting || busy}
                    onClick={() => void submitOrder()}
                  >
                    {busy ? 'Đang chờ ví…' : 'Xác nhận và ký lệnh'}
                  </button>
                </section>
              )}

              {positions.length > 0 && (
                <details className={styles.positions}>
                  <summary>Vị thế mở của ví ({positions.length})</summary>
                  <ul>
                    {positions.map((position) => (
                      <li key={`${position.marketId}:${position.orderId}`}>
                        <span>{shortId(position.marketId)}</span>
                        <span>Mã lệnh {position.orderId.toString()}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {savedOrders.length > 0 && (
                <details className={styles.positions}>
                  <summary>Lệnh đã gửi và trạng thái on-chain ({savedOrders.length})</summary>
                  <ul>
                    {savedOrders.map((order) => (
                      <li key={order.recordId}>
                        <span>
                          {shortId(order.marketId)} · mã {order.recordId}
                        </span>
                        <span>{queueStatus[order.recordId] ?? 'đang đọc'}</span>
                      </li>
                    ))}
                  </ul>
                  <p>
                    Keeper của Predict xử lý lệnh và tự thanh toán các bản ghi vị thế sau khi thị
                    trường hết hạn. Trạng thái settlement và giá quyết toán ở đây được đọc on-chain;
                    giao thức chuyển khoản trả vào tài khoản Predict tự động, không có thao tác
                    “settle” thủ công. Số dư khả dụng phía trên được đọc lại trực tiếp từ chain.
                  </p>
                </details>
              )}
            </section>
          )}
        </div>
      )}

      {notice && (
        <p className={styles.success} role="status">
          {notice}{' '}
          {digest && (
            <a href={`https://suiscan.xyz/testnet/tx/${digest}`} target="_blank" rel="noreferrer">
              Xem giao dịch {shortId(digest)}
            </a>
          )}
        </p>
      )}
      {actionError && (
        <p className={styles.alert} role="alert">
          {actionError}
        </p>
      )}
      <p className={styles.disclosure}>
        Predict là thị trường quyền chọn nhị phân có thời hạn, không phải giao dịch spot. Kết quả
        phụ thuộc giá oracle và điều kiện quyết toán của hợp đồng. DUSDC/SUI trên Testnet không có
        giá trị thật.
      </p>
    </div>
  );
}
