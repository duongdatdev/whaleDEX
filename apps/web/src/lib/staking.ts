import type { SuiGrpcClient } from '@mysten/sui/grpc';
import type { SuiClientTypes } from '@mysten/sui/client';
import { bcs } from '@mysten/sui/bcs';
import { Transaction, coinWithBalance } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';
import { assertTestnet, GAS_BUDGET } from './deepbook';

const SYSTEM_STATE = '0x5';
const SYSTEM_PACKAGE = '0x3';
const STAKED_SUI_TYPE = '0x3::staking_pool::StakedSui';
const SUI_TYPE = '0x2::sui::SUI';
const U64_MAX = (1n << 64n) - 1n;

export type SuiValidator = {
  address: string;
  name: string;
  description: string;
  votingPower: bigint;
  stake: bigint;
  commissionBps: bigint;
  poolId: string;
};

export type SuiStakePosition = {
  id: string;
  validatorAddress: string;
  validatorName: string;
  principal: bigint;
  activationEpoch: bigint;
  currentEpoch: bigint;
};

export type PreparedStakeOperation = {
  transaction: Transaction;
  digest: string;
  gasEstimate: bigint;
  action: 'stake' | 'withdraw';
  owner: string;
  amount: bigint;
  validatorAddress?: string;
  stakeId?: string;
};

function normalizeOwner(owner: string) {
  if (!isValidSuiAddress(owner)) throw new Error('Địa chỉ ví Sui không hợp lệ.');
  return normalizeSuiAddress(owner);
}

function assertAmount(amount: bigint) {
  if (typeof amount !== 'bigint' || amount <= 0n || amount > U64_MAX) {
    throw new Error('Số lượng phải là bigint dương trong giới hạn u64.');
  }
}

function unwrapObject(result: SuiClientTypes.GetObjectResponse<{ json: true }>) {
  if (result.object.json) return result.object.json;
  throw new Error('Không đọc được trạng thái staking trên Sui Testnet.');
}

function moveFields(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const row = value as Record<string, unknown>;
  if (row.fields && typeof row.fields === 'object') return row.fields as Record<string, unknown>;
  return row;
}

function numeric(value: unknown, fallback = 0n) {
  try {
    return BigInt(String(value));
  } catch {
    return fallback;
  }
}

function firstString(...values: unknown[]) {
  return (
    values.find((value): value is string => typeof value === 'string' && value.length > 0) ?? ''
  );
}

/** Read the active validator set directly from the current Sui system state object. */
export async function readSuiValidators(client: SuiGrpcClient): Promise<SuiValidator[]> {
  assertTestnet(client);
  const [service, state] = await Promise.all([
    client.ledgerService.getServiceInfo({}),
    client.getObject({ objectId: SYSTEM_STATE, include: { json: true } }),
  ]);
  if (service.response.chain !== 'testnet') throw new Error('Chỉ hỗ trợ Sui Testnet.');
  const stateFields = moveFields(unwrapObject(state));
  let validatorState: Record<string, unknown> | undefined;
  if (stateFields.validators) {
    validatorState = stateFields;
  } else {
    const version = numeric(stateFields.version, -1n);
    let cursor: string | null = null;
    do {
      const fields: SuiClientTypes.ListDynamicFieldsResponse = await client.listDynamicFields({
        parentId: SYSTEM_STATE,
        limit: 50,
        cursor,
      });
      const wrapper = fields.dynamicFields.find((field: SuiClientTypes.DynamicFieldEntry) => {
        try {
          return numeric(bcs.U64.parse(field.name.bcs)) === version;
        } catch {
          return false;
        }
      });
      if (wrapper) {
        const object = await client.getObject({
          objectId: wrapper.fieldId,
          include: { json: true },
        });
        const wrapperFields = moveFields(unwrapObject(object));
        const value = moveFields(wrapperFields.value);
        validatorState = value.validators ? value : wrapperFields;
        break;
      }
      cursor = fields.hasNextPage ? fields.cursor : null;
    } while (cursor);
  }
  if (!validatorState)
    throw new Error('Không tìm thấy phiên bản validator của system state trên Sui Testnet.');
  const validatorSet = moveFields(validatorState.validators);
  const active = validatorSet.active_validators ?? validatorSet.activeValidators;
  if (!Array.isArray(active)) throw new Error('Sui Testnet không trả danh sách validator hợp lệ.');
  return active.flatMap((item): SuiValidator[] => {
    const row = moveFields(item);
    const metadata = moveFields(row.metadata);
    const address = firstString(
      metadata.sui_address,
      metadata.address,
      metadata.suiAddress,
      row.sui_address,
      row.address,
      row.suiAddress,
    );
    if (!address || !isValidSuiAddress(address)) return [];
    const pool = moveFields(row.staking_pool ?? row.stakingPool);
    const poolId = firstString(pool.id, pool.pool_id, pool.poolId);
    return [
      {
        address: normalizeSuiAddress(address),
        name: firstString(metadata.name, row.name) || 'Validator',
        description: firstString(metadata.description, row.description),
        votingPower: numeric(row.voting_power ?? row.votingPower),
        stake: numeric(pool.sui_balance ?? pool.suiBalance),
        commissionBps: numeric(row.commission_rate ?? row.commissionRate),
        poolId: poolId && isValidSuiAddress(poolId) ? normalizeSuiAddress(poolId) : '',
      },
    ];
  });
}

/** Read owner-controlled StakedSui objects. Principal is on-chain; rewards are not guessed. */
export async function readSuiStakePositions(
  client: SuiGrpcClient,
  owner: string,
): Promise<{ currentEpoch: bigint; positions: SuiStakePosition[] }> {
  const account = normalizeOwner(owner);
  assertTestnet(client);
  const [validators, service] = await Promise.all([
    readSuiValidators(client),
    client.ledgerService.getServiceInfo({}),
  ]);
  const currentEpoch = service.response.epoch ?? 0n;
  const validatorByPool = new Map(validators.filter((v) => v.poolId).map((v) => [v.poolId, v]));
  const positions: SuiStakePosition[] = [];
  let cursor: string | null = null;
  do {
    const page: SuiClientTypes.ListOwnedObjectsResponse<{ json: true }> =
      await client.listOwnedObjects({
        owner: account,
        type: STAKED_SUI_TYPE,
        limit: 50,
        cursor,
        include: { json: true },
      });
    for (const object of page.objects) {
      if (!object.json) continue;
      const fields = moveFields(object.json);
      const poolId = firstString(fields.pool_id, fields.poolId);
      const validator = validatorByPool.get(
        poolId && isValidSuiAddress(poolId) ? normalizeSuiAddress(poolId) : poolId,
      );
      positions.push({
        id: object.objectId,
        validatorAddress: validator?.address ?? '',
        validatorName: validator?.name ?? 'Validator không còn hoạt động',
        principal: numeric(fields.principal),
        activationEpoch: numeric(fields.stake_activation_epoch ?? fields.stakeActivationEpoch),
        currentEpoch,
      });
    }
    cursor = page.hasNextPage ? page.cursor : null;
  } while (cursor);
  return { currentEpoch, positions };
}

async function simulate(
  client: SuiGrpcClient,
  transaction: Transaction,
  fields: Omit<PreparedStakeOperation, 'transaction' | 'digest' | 'gasEstimate'>,
): Promise<PreparedStakeOperation> {
  const bytes = await transaction.build({ client });
  const result = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (result.$kind === 'FailedTransaction')
    throw new Error('Mô phỏng staking thất bại; chưa yêu cầu ví ký.');
  const gas = result.Transaction.effects?.gasUsed;
  if (!gas) throw new Error('Không đọc được ước tính gas staking.');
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

/** Build and simulate a wallet-signed native SUI delegation request. */
export async function prepareSuiStake(
  client: SuiGrpcClient,
  owner: string,
  validatorAddress: string,
  amount: bigint,
) {
  assertAmount(amount);
  const account = normalizeOwner(owner);
  const validator = normalizeOwner(validatorAddress);
  const validators = await readSuiValidators(client);
  if (!validators.some((item) => item.address === validator))
    throw new Error('Validator không nằm trong tập active của Sui Testnet.');
  const sui = await client.getBalance({ owner: account, coinType: SUI_TYPE });
  if (BigInt(sui.balance.balance) < amount + GAS_BUDGET) {
    throw new Error('Ví thiếu SUI để stake và dự phòng gas 0,1 SUI.');
  }
  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  const stakeCoin = transaction.add(coinWithBalance({ type: SUI_TYPE, balance: amount }));
  transaction.moveCall({
    target: `${SYSTEM_PACKAGE}::sui_system::request_add_stake`,
    arguments: [transaction.object(SYSTEM_STATE), stakeCoin, transaction.pure.address(validator)],
  });
  return simulate(client, transaction, {
    action: 'stake',
    owner: account,
    amount,
    validatorAddress: validator,
  });
}

/** Build and simulate withdrawal of one of this wallet's native StakedSui objects. */
export async function prepareSuiStakeWithdrawal(
  client: SuiGrpcClient,
  owner: string,
  stakeId: string,
) {
  const account = normalizeOwner(owner);
  const { positions } = await readSuiStakePositions(client, account);
  const position = positions.find(
    (item) => normalizeSuiAddress(item.id) === normalizeSuiAddress(stakeId),
  );
  if (!position) throw new Error('Không tìm thấy vị thế StakedSui thuộc ví này.');
  const gasBalance = await client.getBalance({ owner: account, coinType: SUI_TYPE });
  if (BigInt(gasBalance.balance.balance) < GAS_BUDGET)
    throw new Error('Ví thiếu SUI dự phòng gas 0,1 SUI.');
  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  transaction.moveCall({
    target: `${SYSTEM_PACKAGE}::sui_system::request_withdraw_stake`,
    arguments: [transaction.object(SYSTEM_STATE), transaction.object(position.id)],
  });
  return simulate(client, transaction, {
    action: 'withdraw',
    owner: account,
    amount: position.principal,
    stakeId: position.id,
  });
}
