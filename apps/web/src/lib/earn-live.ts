import {
  deepbook,
  testnetMarginPools,
  testnetPackageIds,
  testnetPools,
  type MarginManagerState,
} from '@mysten/deepbook-v3';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { normalizeSuiAddress, normalizeStructTag } from '@mysten/sui/utils';
import { MARKET } from './deepbook';

export const EARN_POOL = 'SUI_DBUSDC';
const CAP_SCAN_LIMIT = 50;
const CAP_PAGE_LIMIT = 10;

export const earnAssets = {
  SUI: { symbol: 'SUI', decimals: 9, poolKey: 'SUI' },
  DBUSDC: { symbol: 'DBUSDC', decimals: 6, poolKey: 'DBUSDC' },
} as const;
export type EarnAsset = keyof typeof earnAssets;
export type EarnPoolMetrics = {
  asset: EarnAsset;
  totalSupply: string;
  totalBorrow: string;
  supplyCap: string;
  minBorrow: string;
  maxUtilization: number;
  utilization: number;
  borrowRate: number;
  supplyRate: number;
  borrowableNow: string;
  userSupplies: Record<string, string>;
};
export type EarnManager = {
  id: string;
  state: MarginManagerState;
};
export type EarnSnapshot = {
  network: 'testnet';
  pool: typeof EARN_POOL;
  updatedAt: number;
  enabled: boolean;
  risk: { liquidation: number; minBorrow: number; minWithdraw: number };
  pools: Record<EarnAsset, EarnPoolMetrics>;
  supplierCaps: string[];
  managers: EarnManager[];
};

function normalizeOwner(owner: string) {
  if (!/^0x[0-9a-f]{1,64}$/i.test(owner)) throw new Error('Địa chỉ ví không hợp lệ.');
  return normalizeSuiAddress(owner);
}

function assertTestnet(client: SuiGrpcClient) {
  if (client.network !== 'testnet') throw new Error('Earn Margin chỉ hỗ trợ Sui Testnet.');
}

function normalizeSdkAddress(value: string) {
  return normalizeSuiAddress(value.replace(/^0x0x/i, '0x'));
}

function marginClient(client: SuiGrpcClient, owner: string, managerId?: string) {
  return client.$extend(
    deepbook({
      address: owner,
      marginManagers: managerId ? { [managerId]: { address: managerId, poolKey: EARN_POOL } } : {},
    }),
  ).deepbook;
}

export function sdkAmount(raw: bigint, decimals: number) {
  if (raw <= 0n) throw new Error('Số lượng phải lớn hơn 0.');
  if (raw > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('Số lượng vượt độ chính xác an toàn của SDK DeepBook.');
  const scalar = 10 ** decimals;
  const amount = Number(raw) / scalar;
  if (!Number.isFinite(amount) || BigInt(Math.round(amount * scalar)) !== raw)
    throw new Error('Số lượng không thể biểu diễn chính xác trong giao dịch.');
  return amount;
}

export function calculateSupplyRate(
  borrowRate: number,
  utilization: number,
  protocolSpread: number,
) {
  if (
    !Number.isFinite(borrowRate) ||
    !Number.isFinite(utilization) ||
    !Number.isFinite(protocolSpread) ||
    borrowRate < 0 ||
    utilization < 0 ||
    protocolSpread < 0 ||
    protocolSpread > 1
  ) {
    throw new Error('Thông số lãi suất DeepBook không hợp lệ.');
  }
  return borrowRate * utilization * (1 - protocolSpread);
}

async function verifyMarginDeployment(client: SuiGrpcClient, owner: string) {
  assertTestnet(client);
  const db = marginClient(client, owner);
  const [service, packageResult, suiPool, dbusdcPool, basePoolId, quotePoolId, enabled] =
    await Promise.all([
      client.ledgerService.getServiceInfo({}),
      client.movePackageService.getPackage({ packageId: testnetPackageIds.MARGIN_PACKAGE_ID }),
      db.getMarginPoolId('SUI'),
      db.getMarginPoolId('DBUSDC'),
      db.getBaseMarginPoolId(EARN_POOL),
      db.getQuoteMarginPoolId(EARN_POOL),
      db.isPoolEnabledForMargin(EARN_POOL),
    ]);
  const deployed = packageResult.response.package;
  if (
    service.response.chain !== 'testnet' ||
    !deployed?.storageId ||
    !deployed.originalId ||
    normalizeSuiAddress(deployed.storageId) !==
      normalizeSuiAddress(testnetPackageIds.MARGIN_PACKAGE_ID) ||
    normalizeSuiAddress(suiPool) !== normalizeSuiAddress(testnetMarginPools.SUI!.address) ||
    normalizeSuiAddress(dbusdcPool) !== normalizeSuiAddress(testnetMarginPools.DBUSDC!.address) ||
    normalizeSdkAddress(basePoolId) !== normalizeSuiAddress(testnetMarginPools.SUI!.address) ||
    normalizeSdkAddress(quotePoolId) !== normalizeSuiAddress(testnetMarginPools.DBUSDC!.address) ||
    normalizeSuiAddress(testnetPools[EARN_POOL]!.address) !== normalizeSuiAddress(MARKET.pool)
  ) {
    throw new Error('DeepBook Margin không khớp deployment Sui Testnet.');
  }
  return { db, enabled, marginPackageOriginalId: normalizeSuiAddress(deployed.originalId) };
}

async function listSupplierCaps(client: SuiGrpcClient, owner: string, packageOriginalId: string) {
  const capType = `${packageOriginalId}::margin_pool::SupplierCap`;
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < CAP_PAGE_LIMIT; page++) {
    const result: {
      objects: Array<{
        owner: { $kind: string; AddressOwner?: string };
        type: string;
        objectId: string;
      }>;
      hasNextPage: boolean;
      cursor: string | null;
    } = await client.core.listOwnedObjects({
      owner,
      type: capType,
      limit: CAP_SCAN_LIMIT,
      cursor,
    });
    for (const object of result.objects) {
      if (
        object.owner.$kind !== 'AddressOwner' ||
        !object.owner.AddressOwner ||
        normalizeSuiAddress(object.owner.AddressOwner) !== owner ||
        normalizeStructTag(object.type) !== normalizeStructTag(capType)
      )
        continue;
      ids.push(normalizeSuiAddress(object.objectId));
    }
    if (!result.hasNextPage) return [...new Set(ids)].sort();
    cursor = result.cursor;
    if (!cursor) throw new Error('SupplierCap pagination không hợp lệ.');
  }
  throw new Error('Có quá nhiều SupplierCap để quét an toàn.');
}

async function readPool(
  db: ReturnType<typeof marginClient>,
  asset: EarnAsset,
  capIds: string[],
): Promise<EarnPoolMetrics> {
  const decimals = earnAssets[asset].decimals;
  const [
    totalSupply,
    totalBorrow,
    supplyCap,
    minBorrow,
    maxUtilization,
    borrowRate,
    protocolSpread,
    userSupplies,
  ] = await Promise.all([
    db.getMarginPoolTotalSupply(asset, decimals),
    db.getMarginPoolTotalBorrow(asset, decimals),
    db.getMarginPoolSupplyCap(asset, decimals),
    db.getMarginPoolMinBorrow(asset, decimals),
    db.getMarginPoolMaxUtilizationRate(asset),
    db.getMarginPoolInterestRate(asset),
    db.getMarginPoolProtocolSpread(asset),
    Promise.all(
      capIds.map(async (id) => [id, await db.getUserSupplyAmount(asset, id, decimals)] as const),
    ),
  ]);
  const supply = Number(totalSupply);
  const borrow = Number(totalBorrow);
  if (![supply, borrow, maxUtilization, borrowRate, protocolSpread].every(Number.isFinite))
    throw new Error(`Số liệu pool ${asset} không hợp lệ.`);
  const utilization = supply > 0 ? borrow / supply : 0;
  return {
    asset,
    totalSupply,
    totalBorrow,
    supplyCap,
    minBorrow,
    maxUtilization,
    utilization,
    borrowRate,
    supplyRate: calculateSupplyRate(borrowRate, utilization, protocolSpread),
    borrowableNow: String(Math.max(0, maxUtilization * supply - borrow)),
    userSupplies: Object.fromEntries(userSupplies),
  };
}

async function readManagers(client: SuiGrpcClient, owner: string) {
  const discovery = marginClient(client, owner);
  const ids = await discovery.getMarginManagerIdsForOwner(owner);
  const managers: EarnManager[] = [];
  for (const id of [...new Set(ids.map((value) => normalizeSuiAddress(value)))]) {
    const candidate = marginClient(client, owner, id);
    try {
      const [managerOwner, poolId] = await Promise.all([
        candidate.getMarginManagerOwner(id),
        candidate.getMarginManagerDeepbookPool(id),
      ]);
      if (
        normalizeSuiAddress(managerOwner) !== owner ||
        normalizeSuiAddress(poolId) !== normalizeSuiAddress(testnetPools[EARN_POOL]!.address)
      ) {
        continue;
      }
      const state = await candidate.getMarginManagerState(id, 9);
      if (normalizeSuiAddress(state.managerId) !== id) throw new Error('MarginManager mismatch');
      managers.push({ id, state });
    } catch {
      // A registry entry for another DeepBook pool is not a SUI/DBUSDC manager.
    }
  }
  return managers;
}

export async function readEarnSnapshot(
  client: SuiGrpcClient,
  owner?: string,
  now: () => number = Date.now,
): Promise<EarnSnapshot> {
  const address = normalizeOwner(owner ?? '0x1');
  const { db, enabled, marginPackageOriginalId } = await verifyMarginDeployment(client, address);
  const [supplierCaps, risk, pools, managers] = await Promise.all([
    owner ? listSupplierCaps(client, address, marginPackageOriginalId) : Promise.resolve([]),
    Promise.all([
      db.getLiquidationRiskRatio(EARN_POOL),
      db.getMinBorrowRiskRatio(EARN_POOL),
      db.getMinWithdrawRiskRatio(EARN_POOL),
    ]),
    Promise.all([readPool(db, 'SUI', []), readPool(db, 'DBUSDC', [])]),
    owner ? readManagers(client, address) : Promise.resolve([]),
  ]);
  const positions = await Promise.all(
    supplierCaps.map(
      async (id) =>
        [
          id,
          await Promise.all([
            db.getUserSupplyAmount('SUI', id, earnAssets.SUI.decimals),
            db.getUserSupplyAmount('DBUSDC', id, earnAssets.DBUSDC.decimals),
          ]),
        ] as const,
    ),
  );
  for (const pool of pools) {
    pool.userSupplies = Object.fromEntries(
      positions.map(([id, values]) => [id, values[pool.asset === 'SUI' ? 0 : 1]]),
    );
  }
  return {
    network: 'testnet',
    pool: EARN_POOL,
    updatedAt: now(),
    enabled,
    risk: { liquidation: risk[0], minBorrow: risk[1], minWithdraw: risk[2] },
    pools: { SUI: pools[0]!, DBUSDC: pools[1]! },
    supplierCaps,
    managers,
  };
}

export type EarnOperation =
  | { kind: 'create-supplier-cap' }
  | { kind: 'create-margin-manager' }
  | { kind: 'supply' | 'withdraw-supply'; asset: EarnAsset; supplierCapId: string; amount: bigint }
  | {
      kind: 'deposit-collateral' | 'withdraw-collateral';
      asset: EarnAsset;
      managerId: string;
      amount: bigint;
    }
  | { kind: 'borrow-quote' | 'repay-quote'; amount: bigint; managerId: string };

async function verifySupplierCap(
  client: SuiGrpcClient,
  owner: string,
  id: string,
  packageOriginalId: string,
) {
  const capType = `${packageOriginalId}::margin_pool::SupplierCap`;
  const capId = normalizeSuiAddress(id);
  const owned = await client.core.getObject({ objectId: capId, include: { content: true } });
  if (
    owned.object.owner.$kind !== 'AddressOwner' ||
    normalizeSuiAddress(owned.object.owner.AddressOwner) !== owner ||
    normalizeStructTag(owned.object.type) !== normalizeStructTag(capType)
  ) {
    throw new Error('SupplierCap không thuộc ví này hoặc không hợp lệ.');
  }
  return capId;
}

async function verifiedMarginClient(client: SuiGrpcClient, owner: string, managerId: string) {
  const id = normalizeSuiAddress(managerId);
  const candidate = marginClient(client, owner, id);
  const [managerOwner, poolId] = await Promise.all([
    candidate.getMarginManagerOwner(id),
    candidate.getMarginManagerDeepbookPool(id),
  ]);
  if (
    normalizeSuiAddress(managerOwner) !== owner ||
    normalizeSuiAddress(poolId) !== normalizeSuiAddress(testnetPools[EARN_POOL]!.address)
  ) {
    throw new Error('MarginManager không thuộc ví này hoặc sai pool.');
  }
  return { candidate, id };
}

export async function prepareEarnOperation(
  client: SuiGrpcClient,
  owner: string,
  operation: EarnOperation,
): Promise<Transaction> {
  const address = normalizeOwner(owner);
  assertTestnet(client);
  const { db, marginPackageOriginalId } = await verifyMarginDeployment(client, address);
  const transaction = new Transaction();
  transaction.setSender(address);
  if (operation.kind === 'create-supplier-cap') {
    const cap = transaction.add(db.marginPool.mintSupplierCap());
    transaction.transferObjects([cap], address);
    return transaction;
  }
  if (operation.kind === 'create-margin-manager') {
    db.marginManager.newMarginManager(EARN_POOL)(transaction);
    return transaction;
  }
  if (operation.kind === 'supply' || operation.kind === 'withdraw-supply') {
    const capId = await verifySupplierCap(
      client,
      address,
      operation.supplierCapId,
      marginPackageOriginalId,
    );
    const amount = sdkAmount(operation.amount, earnAssets[operation.asset].decimals);
    if (operation.kind === 'supply') {
      db.marginPool.supplyToMarginPool(
        operation.asset,
        transaction.object(capId),
        amount,
      )(transaction);
    } else {
      const coin = transaction.add(
        db.marginPool.withdrawFromMarginPool(operation.asset, transaction.object(capId), amount),
      );
      transaction.transferObjects([coin], address);
    }
    return transaction;
  }

  if (!('managerId' in operation)) throw new Error('MarginManager không hợp lệ.');
  const { candidate, id } = await verifiedMarginClient(client, address, operation.managerId);
  const updatePrice = () => candidate.getPriceInfoObjects(transaction, ['SUI', 'DBUSDC']);
  await updatePrice();
  if (operation.kind === 'deposit-collateral' || operation.kind === 'withdraw-collateral') {
    const amount = sdkAmount(operation.amount, earnAssets[operation.asset].decimals);
    if (operation.kind === 'deposit-collateral') {
      const deposit =
        operation.asset === 'SUI'
          ? candidate.marginManager.depositBase({ managerKey: id, amount })
          : candidate.marginManager.depositQuote({ managerKey: id, amount });
      await deposit(transaction);
    } else {
      const withdraw =
        operation.asset === 'SUI'
          ? candidate.marginManager.withdrawBase(id, amount)
          : candidate.marginManager.withdrawQuote(id, amount);
      const coin = await withdraw(transaction);
      transaction.transferObjects([coin], address);
    }
  } else {
    const amount = sdkAmount(operation.amount, earnAssets.DBUSDC.decimals);
    const move =
      operation.kind === 'borrow-quote'
        ? candidate.marginManager.borrowQuote(id, amount)
        : candidate.marginManager.repayQuote(id, amount);
    await move(transaction);
  }
  return transaction;
}

export async function simulateEarnTransaction(client: SuiGrpcClient, transaction: Transaction) {
  const result = await client.core.simulateTransaction({
    transaction,
    include: { effects: true, commandResults: true },
  });
  if (result.FailedTransaction || !result.commandResults)
    throw new Error(
      result.FailedTransaction?.status.error?.message ?? 'Mô phỏng giao dịch thất bại.',
    );
  return result;
}
