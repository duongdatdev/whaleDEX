import { testnetCoins, testnetPackageIds, testnetPools } from '@mysten/deepbook-v3';
import { normalizeSuiAddress, normalizeStructTag } from '@mysten/sui/utils';
import { z } from 'zod';
import {
  marketAssetSymbols,
  type AccountAssetSymbol,
  type AccountHistoryMarket,
} from '@whaledex/shared';

const account = z.string().regex(/^0x[a-f0-9]{64}$/);
const safeAmount = z
  .union([z.string().regex(/^-?\d{1,30}$/), z.number().int().refine(Number.isSafeInteger)])
  .transform((value) => BigInt(value));
const ledgerAddress = z.object({ address: account });
const input = z.object({ objectId: account.optional() });
const moveCall = z.object({
  package: account,
  module: z.string(),
  function: z.string(),
  arguments: z
    .array(z.object({ kind: z.string(), input: z.number().int().nonnegative().optional() }))
    .default([]),
});
const programmable = z.object({
  inputs: z.array(input).default([]),
  commands: z.array(z.object({ moveCall: moveCall.optional() }).passthrough()).default([]),
});
const walletNode = z.object({
  digest: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
  sender: ledgerAddress.nullable(),
  gasInput: z.object({ gasSponsor: ledgerAddress.nullable() }).nullable(),
  transactionJson: z
    .object({ kind: z.object({ programmableTransaction: programmable.optional() }) })
    .nullable(),
  effects: z
    .object({
      timestamp: z.string(),
      status: z.enum(['SUCCESS', 'FAILURE']),
      checkpoint: z.object({ sequenceNumber: z.number().int().nonnegative() }).nullable(),
      gasEffects: z
        .object({
          gasSummary: z.object({
            computationCost: safeAmount,
            storageCost: safeAmount,
            storageRebate: safeAmount,
          }),
        })
        .nullable(),
      balanceChanges: z.object({
        pageInfo: z.object({ hasNextPage: z.boolean() }),
        nodes: z.array(
          z.object({
            owner: ledgerAddress,
            coinType: z.object({ repr: z.string() }),
            amount: safeAmount,
          }),
        ),
      }),
    })
    .nullable(),
});
const graphqlResponse = z.object({
  data: z.object({
    transactions: z.object({
      pageInfo: z.object({ hasPreviousPage: z.boolean() }),
      nodes: z.array(z.unknown()),
    }),
  }),
});

const symbols: readonly AccountAssetSymbol[] = ['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC'];
type WalletAsset = AccountAssetSymbol;
const coinSymbols = new Map(
  symbols.map((symbol) => [normalizeStructTag(testnetCoins[symbol]!.type), symbol]),
);
const supportedPools = new Map<string, readonly [WalletAsset, WalletAsset]>(
  (Object.keys(marketAssetSymbols) as AccountHistoryMarket[]).map((market) => [
    normalizeSuiAddress(testnetPools[market]!.address),
    marketAssetSymbols[market],
  ]),
);
const deepBook = normalizeSuiAddress(testnetPackageIds.DEEPBOOK_PACKAGE_ID);
const framework = normalizeSuiAddress('0x2');

const walletActivityQuery = `query WalletActivity($owner: SuiAddress!) {
  transactions(last: 24, filter: {affectedAddress: $owner}) {
    pageInfo { hasPreviousPage }
    nodes {
      digest sender { address } gasInput { gasSponsor { address } } transactionJson
      effects {
        timestamp status checkpoint { sequenceNumber }
        gasEffects { gasSummary { computationCost storageCost storageRebate } }
        balanceChanges(first: 40) {
          pageInfo { hasNextPage }
          nodes { amount coinType { repr } owner { address } }
        }
      }
    }
  }
}`;

export type WalletActivity = {
  digest: string;
  time: number;
  checkpoint: number;
  kind: 'swap' | 'manager-transfer' | 'external-transfer' | 'unclassified';
  managerId?: string;
  deltas: Partial<Record<WalletAsset, string>>;
  gasSuiRaw: string;
};

function classify(
  node: z.infer<typeof walletNode>,
  owner: string,
  managers: ReadonlySet<string>,
  allAmounts: readonly bigint[],
  assetDeltas: Partial<Record<WalletAsset, string>>,
) {
  const transaction = node.transactionJson?.kind.programmableTransaction;
  if (!transaction || node.effects?.status !== 'SUCCESS') return {};
  const calls = transaction.commands.flatMap(({ moveCall: call }) => (call ? [call] : []));
  const protocolCalls = calls.filter(
    (call) => call.package !== framework || call.module !== 'coin',
  );
  const [primary] = protocolCalls;
  if (
    protocolCalls.length === 1 &&
    primary?.package === deepBook &&
    node.sender?.address === owner
  ) {
    const source = primary.arguments[0];
    const objectId =
      source?.kind === 'INPUT' && source.input !== undefined
        ? transaction.inputs[source.input]?.objectId
        : undefined;
    const pair = objectId ? supportedPools.get(objectId) : undefined;
    const base = pair ? BigInt(assetDeltas[pair[0]] ?? '0') : 0n;
    const quote = pair ? BigInt(assetDeltas[pair[1]] ?? '0') : 0n;
    if (
      primary.module === 'pool' &&
      ['swap_exact_base_for_quote', 'swap_exact_quote_for_base'].includes(primary.function) &&
      base !== 0n &&
      quote !== 0n &&
      base > 0n !== quote > 0n
    )
      return { kind: 'swap' as const };
    if (
      primary.module === 'balance_manager' &&
      ['deposit', 'withdraw'].includes(primary.function) &&
      objectId &&
      managers.has(objectId) &&
      Object.keys(assetDeltas).length === 1
    )
      return { kind: 'manager-transfer' as const, managerId: objectId };
  }
  if (
    transaction.commands.some((command) => 'transferObjects' in command) &&
    protocolCalls.length === 0 &&
    (allAmounts.every((amount) => amount > 0n) || allAmounts.every((amount) => amount < 0n))
  )
    return { kind: 'external-transfer' as const };
  return {};
}

/** Read bounded Testnet balance changes without guessing the nature of ambiguous transactions. */
export function createPortfolioWalletActivityReader(read: typeof fetch = fetch) {
  return async (owner: string, managerIds: readonly string[]) => {
    const address = account.parse(owner);
    const managers = new Set(managerIds.map((manager) => account.parse(manager)));
    const response = await read('https://graphql.testnet.sui.io/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: walletActivityQuery, variables: { owner: address } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error('Wallet activity provider unavailable');
    const result: unknown = await response.json();
    if (typeof result === 'object' && result !== null && 'errors' in result)
      throw new Error('Wallet activity provider returned an incomplete response');
    const { nodes, pageInfo } = graphqlResponse.parse(result).data.transactions;
    let mayBeTruncated = pageInfo.hasPreviousPage;
    const transactions: WalletActivity[] = [];
    for (const rawNode of [...nodes].reverse()) {
      const parsed = walletNode.safeParse(rawNode);
      if (!parsed.success) {
        mayBeTruncated = true;
        continue;
      }
      const node = parsed.data;
      const effects = node.effects;
      const time = effects ? Date.parse(effects.timestamp) : Number.NaN;
      if (
        !effects?.checkpoint ||
        !Number.isFinite(time) ||
        effects.balanceChanges.pageInfo.hasNextPage
      ) {
        mayBeTruncated = true;
        continue;
      }
      const gas = effects.gasEffects?.gasSummary;
      const gasSuiRaw =
        node.gasInput?.gasSponsor?.address === address && gas
          ? gas.computationCost + gas.storageCost - gas.storageRebate
          : 0n;
      const net = new Map<string, bigint>();
      for (const item of effects.balanceChanges.nodes) {
        if (item.owner.address !== address) continue;
        const type = normalizeStructTag(item.coinType.repr);
        net.set(type, (net.get(type) ?? 0n) + item.amount);
      }
      const sui = normalizeStructTag(testnetCoins.SUI!.type);
      if (gasSuiRaw) net.set(sui, (net.get(sui) ?? 0n) + gasSuiRaw);
      const deltas: WalletActivity['deltas'] = {};
      const allAmounts: bigint[] = [];
      for (const [type, amount] of net) {
        if (!amount) continue;
        allAmounts.push(amount);
        const symbol = coinSymbols.get(type);
        if (symbol) deltas[symbol] = String(amount);
      }
      if (!Object.keys(deltas).length && !gasSuiRaw) continue;
      const category = classify(node, address, managers, allAmounts, deltas);
      transactions.push({
        digest: node.digest,
        time,
        checkpoint: effects.checkpoint.sequenceNumber,
        kind: category.kind ?? 'unclassified',
        managerId: category.managerId,
        deltas,
        gasSuiRaw: String(gasSuiRaw),
      });
    }
    return { transactions, mayBeTruncated };
  };
}
