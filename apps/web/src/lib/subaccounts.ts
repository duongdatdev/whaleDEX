import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { accountAssetSymbols } from '@whaledex/shared';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';
import { assertTestnet, GAS_BUDGET } from './deepbook';
import {
  buildCreateBalanceManagerTransaction,
  buildRegisterBalanceManagerTransaction,
  extractCreatedBalanceManagerId,
  findOwnedBalanceManagers,
  readBalanceManagerPortfolio,
  verifyBalanceManager,
  type BalanceManagerCoinKey,
  type PreparedBalanceManagerOperation,
  type VerifiedBalanceManager,
} from './balance-manager';
import { testnetCoins, testnetPackageIds } from '@mysten/deepbook-v3';

export type Subaccount = VerifiedBalanceManager & {
  name: string;
};

export type PreparedSubaccountTransfer = Omit<PreparedBalanceManagerOperation, 'action'> & {
  action: 'transfer';
  sourceId: string;
  destinationId: string;
};

const coinTypes: Record<BalanceManagerCoinKey, string> = {
  ...Object.fromEntries(accountAssetSymbols.map((symbol) => [symbol, testnetCoins[symbol]!.type])),
} as Record<BalanceManagerCoinKey, string>;

function normalizeOwner(owner: string) {
  if (!isValidSuiAddress(owner)) throw new Error('Địa chỉ ví Sui không hợp lệ.');
  return normalizeSuiAddress(owner);
}

/** A wallet-owned manager is an isolated DeepBook account; no server holds a key or funds. */
export async function listSubaccounts(client: SuiGrpcClient, owner: string): Promise<Subaccount[]> {
  const account = normalizeOwner(owner);
  assertTestnet(client);
  const managers = (await findOwnedBalanceManagers(client, account)).sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  return managers.map((manager, index) => ({
    ...manager,
    name: `Tài khoản ${index + 1}`,
  }));
}

/** First step: create and share an empty manager; the wallet must sign this transaction. */
export function prepareSubaccountCreation(client: SuiGrpcClient, owner: string) {
  return buildCreateBalanceManagerTransaction(client, normalizeOwner(owner));
}

/** Second step: register a newly-created manager in the wallet's DeepBook registry. */
export function prepareSubaccountRegistration(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
) {
  return buildRegisterBalanceManagerTransaction(client, normalizeOwner(owner), managerId);
}

/** Resolve a created manager ID from the wallet execution result for registration. */
export function resolveCreatedSubaccount(client: SuiGrpcClient, result: unknown) {
  return extractCreatedBalanceManagerId(
    client,
    result as Parameters<typeof extractCreatedBalanceManagerId>[1],
  );
}

/** Deposit and withdrawal share the audited owner and balance checks used by the spot account. */
export async function readSubaccountPortfolio(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
) {
  return readBalanceManagerPortfolio(client, normalizeOwner(owner), managerId);
}

/** Move available assets atomically between two managers controlled by the same wallet. */
export async function prepareSubaccountTransfer(
  client: SuiGrpcClient,
  owner: string,
  sourceId: string,
  destinationId: string,
  coinKey: BalanceManagerCoinKey,
  amount: bigint,
): Promise<PreparedSubaccountTransfer> {
  const account = normalizeOwner(owner);
  assertTestnet(client);
  if (sourceId === destinationId) throw new Error('Chọn hai tài khoản khác nhau để chuyển.');
  if (typeof amount !== 'bigint' || amount <= 0n || amount > (1n << 64n) - 1n) {
    throw new Error('Số lượng chuyển phải là bigint dương trong giới hạn u64.');
  }
  const [source, destination, gas] = await Promise.all([
    verifyBalanceManager(client, account, sourceId),
    verifyBalanceManager(client, account, destinationId),
    client.getBalance({ owner: account, coinType: testnetCoins.SUI!.type }),
  ]);
  if (source.id === destination.id) throw new Error('Chọn hai tài khoản khác nhau để chuyển.');
  if (BigInt(gas.balance.balance) < GAS_BUDGET) throw new Error('Thiếu SUI dự phòng gas 0,1 SUI.');
  const portfolio = await readBalanceManagerPortfolio(client, account, source.id);
  if (portfolio.available[coinKey] < amount) {
    throw new Error('Số dư khả dụng không đủ; tài sản đang khóa trong lệnh không thể chuyển.');
  }

  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  const coinType = coinTypes[coinKey];
  const withdrawn = transaction.moveCall({
    target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::balance_manager::withdraw`,
    typeArguments: [coinType],
    arguments: [transaction.object(source.id), transaction.pure.u64(amount)],
  });
  transaction.moveCall({
    target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::balance_manager::deposit`,
    typeArguments: [coinType],
    arguments: [transaction.object(destination.id), withdrawn],
  });
  const bytes = await transaction.build({ client });
  const result = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (result.$kind === 'FailedTransaction')
    throw new Error('Mô phỏng chuyển giữa tài khoản thất bại; chưa yêu cầu ví ký.');
  const gasUsed = result.Transaction.effects?.gasUsed;
  if (!gasUsed) throw new Error('Không đọc được ước tính gas cho giao dịch.');
  const estimated =
    BigInt(gasUsed.computationCost) + BigInt(gasUsed.storageCost) - BigInt(gasUsed.storageRebate);
  const prepared = Transaction.from(bytes);
  return {
    transaction: prepared,
    digest: await prepared.getDigest(),
    gasEstimate: estimated > 0n ? estimated : 0n,
    action: 'transfer',
    owner: account,
    managerId: source.id,
    coinKey,
    amount,
    sourceId: source.id,
    destinationId: destination.id,
  };
}
