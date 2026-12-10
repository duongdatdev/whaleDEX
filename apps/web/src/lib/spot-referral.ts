import { deepbook, testnetPackageIds } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import type { SuiClientTypes } from '@mysten/sui/client';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress, normalizeStructTag } from '@mysten/sui/utils';
import { GAS_BUDGET, MARKET, assertTestnet, verifyMarket } from './deepbook';
import { verifyBalanceManager } from './balance-manager';

const MANAGER_KEY = 'WHALEDEX_REFERRAL_MANAGER';

export type PoolReferral = {
  id: string;
  owner: string;
  poolId: string;
  multiplier: number;
  packageOriginalId: string;
};

export type ReferralBalancesRaw = {
  base: bigint;
  quote: bigint;
  deep: bigint;
};

export type PreparedReferralTransaction = {
  transaction: Transaction;
  digest: string;
  gasEstimate: bigint;
  owner: string;
  action: 'create-referral' | 'set-manager-referral' | 'claim-referral-fees';
  referralId?: string;
  managerId?: string;
  multiplier?: number;
  existingReferralId?: string | null;
};

type ReferralExecution = {
  Transaction?: {
    effects?: { changedObjects?: Array<{ idOperation?: string; objectId?: string }> };
    objectTypes?: Record<string, string>;
  };
};

function normalizeOwner(owner: string) {
  if (!isValidSuiAddress(owner)) throw new Error('Địa chỉ ví Sui không hợp lệ.');
  return normalizeSuiAddress(owner);
}

function deepBookClient(client: SuiGrpcClient, owner: string, managerId?: string) {
  return client.$extend(
    deepbook({
      address: owner,
      ...(managerId ? { balanceManagers: { [MANAGER_KEY]: { address: managerId } } } : {}),
    }),
  );
}

function assertMultiplier(multiplier: number) {
  if (
    !Number.isFinite(multiplier) ||
    multiplier < 0.1 ||
    multiplier > 2 ||
    Math.round(multiplier * 10) !== multiplier * 10
  ) {
    throw new Error('Multiplier phải từ 0,1x đến 2,0x, theo bước 0,1x.');
  }
}

function rawResultValues(
  result: SuiClientTypes.SimulateTransactionResult<{ commandResults: true }>,
  commandIndex = 0,
) {
  if (result.$kind === 'FailedTransaction')
    throw new Error('Không đọc được dữ liệu referral on-chain.');
  const values = result.commandResults?.[commandIndex]?.returnValues;
  if (!values?.length) throw new Error('DeepBook Testnet không trả dữ liệu referral hợp lệ.');
  return values.map((value) => value.bcs);
}

async function simulate(
  client: SuiGrpcClient,
  transaction: Transaction,
  fields: Omit<PreparedReferralTransaction, 'transaction' | 'digest' | 'gasEstimate'>,
): Promise<PreparedReferralTransaction> {
  const bytes = await transaction.build({ client });
  const result = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (result.$kind === 'FailedTransaction') {
    throw new Error('Mô phỏng giao dịch referral thất bại; ví chưa được yêu cầu ký.');
  }
  const gas = result.Transaction.effects?.gasUsed;
  if (!gas) throw new Error('Không đọc được ước tính phí giao dịch referral.');
  const estimate =
    BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate);
  const prepared = Transaction.from(bytes);
  return {
    ...fields,
    transaction: prepared,
    digest: await prepared.getDigest(),
    gasEstimate: estimate > 0n ? estimate : 0n,
  };
}

async function getPackageOriginalId(client: SuiGrpcClient) {
  assertTestnet(client);
  const [{ response: service }, { response }] = await Promise.all([
    client.ledgerService.getServiceInfo({}),
    client.movePackageService.getPackage({ packageId: testnetPackageIds.DEEPBOOK_PACKAGE_ID }),
  ]);
  const deployed = response.package;
  if (
    service.chain !== 'testnet' ||
    !deployed?.originalId ||
    !deployed.storageId ||
    normalizeSuiAddress(deployed.storageId) !==
      normalizeSuiAddress(testnetPackageIds.DEEPBOOK_PACKAGE_ID)
  ) {
    throw new Error('DeepBook package không khớp deployment Sui Testnet trong SDK.');
  }
  return normalizeSuiAddress(deployed.originalId);
}

/** Verify the owned Testnet DeepBookPoolReferral, associated pool, and current multiplier. */
export async function verifySpotPoolReferral(
  client: SuiGrpcClient,
  owner: string,
  referralId: string,
): Promise<PoolReferral> {
  const account = normalizeOwner(owner);
  const id = normalizeSuiAddress(referralId);
  await verifyMarket(client);
  const [packageOriginalId, object, db] = await Promise.all([
    getPackageOriginalId(client),
    client.getObject({ objectId: id }),
    Promise.resolve(deepBookClient(client, account)),
  ]);
  const expectedType = `${packageOriginalId}::balance_manager::DeepBookPoolReferral`;
  if (normalizeStructTag(object.object.type) !== normalizeStructTag(expectedType)) {
    throw new Error('ID không phải DeepBookPoolReferral của deployment Sui Testnet.');
  }
  if (object.object.owner.$kind !== 'Shared') {
    throw new Error('DeepBookPoolReferral không ở trạng thái shared trên Testnet.');
  }
  const [actualOwner, poolId, multiplier] = await Promise.all([
    db.deepbook.balanceManagerReferralOwner(id),
    db.deepbook.balanceManagerReferralPoolId(id),
    db.deepbook.poolReferralMultiplier(MARKET.key, id),
  ]);
  if (normalizeSuiAddress(poolId) !== normalizeSuiAddress(MARKET.pool)) {
    throw new Error('Referral thuộc pool khác SUI/DBUSDC Testnet.');
  }
  return {
    id,
    owner: normalizeSuiAddress(actualOwner),
    poolId: normalizeSuiAddress(poolId),
    multiplier,
    packageOriginalId,
  };
}

/** Read exact raw-unit fees for a shared referral. SDK's convenience query converts through Number. */
export async function readSpotReferralBalances(
  client: SuiGrpcClient,
  owner: string,
  referralId: string,
): Promise<ReferralBalancesRaw> {
  const account = normalizeOwner(owner);
  const referral = await verifySpotPoolReferral(client, account, referralId);
  const db = deepBookClient(client, account);
  const transaction = new Transaction();
  transaction.setSender(account);
  db.deepbook.deepBook.getPoolReferralBalances(MARKET.key, referral.id)(transaction);
  const result = await client.core.simulateTransaction({
    transaction,
    include: { commandResults: true },
  });
  const values = rawResultValues(result);
  if (values.length < 3) throw new Error('DeepBook Testnet không trả đủ ba loại phí referral.');
  return {
    base: BigInt(bcs.U64.parse(values[0]!)),
    quote: BigInt(bcs.U64.parse(values[1]!)),
    deep: BigInt(bcs.U64.parse(values[2]!)),
  };
}

/** Simulate the real SDK mint_referral entry point for SUI/DBUSDC before wallet approval. */
export async function prepareCreateSpotReferral(
  client: SuiGrpcClient,
  owner: string,
  multiplier: number,
) {
  assertMultiplier(multiplier);
  const account = normalizeOwner(owner);
  await Promise.all([verifyMarket(client), getPackageOriginalId(client)]);
  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  deepBookClient(client, account).deepbook.deepBook.mintReferral(
    MARKET.key,
    multiplier,
  )(transaction);
  return simulate(client, transaction, { owner: account, action: 'create-referral', multiplier });
}

/** Resolve the newly minted owned referral from an actual successful wallet execution result. */
export async function extractCreatedSpotReferralId(
  client: SuiGrpcClient,
  result: ReferralExecution,
) {
  const packageOriginalId = await getPackageOriginalId(client);
  const expectedType = normalizeStructTag(
    `${packageOriginalId}::balance_manager::DeepBookPoolReferral`,
  );
  const created = result.Transaction?.effects?.changedObjects?.find((item) => {
    if (item.idOperation !== 'Created' || !item.objectId) return false;
    const type = result.Transaction?.objectTypes?.[item.objectId];
    return Boolean(type && normalizeStructTag(type) === expectedType);
  });
  if (!created?.objectId)
    throw new Error('Không tìm thấy referral object mới trong kết quả giao dịch.');
  return normalizeSuiAddress(created.objectId);
}

/** Read the currently associated referral for this verified BalanceManager and pool. */
export async function readBalanceManagerSpotReferral(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
) {
  const account = normalizeOwner(owner);
  const manager = await verifyBalanceManager(client, account, managerId);
  const db = deepBookClient(client, account, manager.id);
  const transaction = new Transaction();
  transaction.setSender(account);
  db.deepbook.balanceManager.getBalanceManagerReferralId(MANAGER_KEY, MARKET.key)(transaction);
  const result = await client.core.simulateTransaction({
    transaction,
    include: { commandResults: true },
  });
  const bytes = rawResultValues(result)[0];
  if (!bytes) throw new Error('Không đọc được referral hiện tại của BalanceManager.');
  const id = bcs.option(bcs.Address).parse(bytes);
  return { managerId: manager.id, referralId: id ? normalizeSuiAddress(id) : null };
}

/** Associate an owner- and pool-verified referral; a freshly minted TradeCap authorizes set. */
export async function prepareSetBalanceManagerSpotReferral(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
  referralId: string,
) {
  const account = normalizeOwner(owner);
  const [manager, referral, current] = await Promise.all([
    verifyBalanceManager(client, account, managerId),
    verifySpotPoolReferral(client, account, referralId),
    readBalanceManagerSpotReferral(client, account, managerId),
  ]);
  if (referral.poolId !== normalizeSuiAddress(MARKET.pool)) {
    throw new Error('Referral không áp dụng cho pool SUI/DBUSDC.');
  }
  const db = deepBookClient(client, account, manager.id);
  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  const tradeCap = transaction.add(db.deepbook.balanceManager.mintTradeCap(MANAGER_KEY));
  db.deepbook.balanceManager.setBalanceManagerReferral(
    MANAGER_KEY,
    referral.id,
    tradeCap,
  )(transaction);
  transaction.transferObjects([tradeCap], account);
  const prepared = await simulate(client, transaction, {
    owner: account,
    action: 'set-manager-referral',
    referralId: referral.id,
    managerId: manager.id,
    existingReferralId: current.referralId,
  });
  return prepared;
}

/** Claim and transfer all protocol-accounted referral fee coins to the verified wallet owner. */
export async function prepareClaimSpotReferralFees(
  client: SuiGrpcClient,
  owner: string,
  referralId: string,
) {
  const account = normalizeOwner(owner);
  const [referral, balances] = await Promise.all([
    verifySpotPoolReferral(client, account, referralId),
    readSpotReferralBalances(client, account, referralId),
  ]);
  if (referral.owner !== account)
    throw new Error('Chỉ chủ sở hữu referral mới có thể nhận các phí này.');
  if (balances.base === 0n && balances.quote === 0n && balances.deep === 0n) {
    throw new Error('Referral chưa có phí taker khả dụng để nhận.');
  }
  const db = deepBookClient(client, account);
  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  const { baseRewards, quoteRewards, deepRewards } = db.deepbook.deepBook.claimPoolReferralRewards(
    MARKET.key,
    referral.id,
  )(transaction);
  transaction.transferObjects([baseRewards, quoteRewards, deepRewards], account);
  return simulate(client, transaction, {
    owner: account,
    action: 'claim-referral-fees',
    referralId: referral.id,
  });
}
