import { deepbook, testnetCoins, testnetPools } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { formatUnits, parseUnits } from './amounts';
import type { marketIdSchema } from '@whaledex/shared';
import type { z } from 'zod';

export type MarketId = z.infer<typeof marketIdSchema>;

export const MARKETS = {
  SUI_DBUSDC: {
    key: 'SUI_DBUSDC',
    pool: testnetPools.SUI_DBUSDC!.address,
    base: { symbol: 'SUI', type: testnetCoins.SUI!.type, decimals: 9 },
    quote: { symbol: 'DBUSDC', type: testnetCoins.DBUSDC!.type, decimals: 6 },
    fee: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  },
  DEEP_SUI: {
    key: 'DEEP_SUI',
    pool: testnetPools.DEEP_SUI!.address,
    base: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
    quote: { symbol: 'SUI', type: testnetCoins.SUI!.type, decimals: 9 },
    fee: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  },
  DEEP_DBUSDC: {
    key: 'DEEP_DBUSDC',
    pool: testnetPools.DEEP_DBUSDC!.address,
    base: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
    quote: { symbol: 'DBUSDC', type: testnetCoins.DBUSDC!.type, decimals: 6 },
    fee: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  },
  DBUSDT_DBUSDC: {
    key: 'DBUSDT_DBUSDC',
    pool: testnetPools.DBUSDT_DBUSDC!.address,
    base: { symbol: 'DBUSDT', type: testnetCoins.DBUSDT!.type, decimals: 6 },
    quote: { symbol: 'DBUSDC', type: testnetCoins.DBUSDC!.type, decimals: 6 },
    fee: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  },
  WAL_SUI: {
    key: 'WAL_SUI',
    pool: testnetPools.WAL_SUI!.address,
    base: { symbol: 'WAL', type: testnetCoins.WAL!.type, decimals: 9 },
    quote: { symbol: 'SUI', type: testnetCoins.SUI!.type, decimals: 9 },
    fee: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  },
  WAL_DBUSDC: {
    key: 'WAL_DBUSDC',
    pool: testnetPools.WAL_DBUSDC!.address,
    base: { symbol: 'WAL', type: testnetCoins.WAL!.type, decimals: 9 },
    quote: { symbol: 'DBUSDC', type: testnetCoins.DBUSDC!.type, decimals: 6 },
    fee: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  },
  DBTC_DBUSDC: {
    key: 'DBTC_DBUSDC',
    pool: testnetPools.DBTC_DBUSDC!.address,
    base: { symbol: 'DBTC', type: testnetCoins.DBTC!.type, decimals: 8 },
    quote: { symbol: 'DBUSDC', type: testnetCoins.DBUSDC!.type, decimals: 6 },
    fee: { symbol: 'DEEP', type: testnetCoins.DEEP!.type, decimals: 6 },
  },
} as const;
export const MARKET = MARKETS.SUI_DBUSDC;
export type MarketDefinition = (typeof MARKETS)[MarketId];
export const getMarket = (id: MarketId): MarketDefinition => MARKETS[id];
/** Allowlisted coins of a market with duplicate fee coins removed, keyed stably by coin type. */
export function allowlistedCoins(id: MarketId) {
  const market = getMarket(id);
  return [market.base, market.quote, market.fee].filter(
    (coin, index, coins) => coins.findIndex((item) => item.type === coin.type) === index,
  );
}
export type Side = 'sell' | 'buy';
export const GAS_BUDGET = 100_000_000n;
export const QUOTE_TTL = 30_000;

export function assertTestnet(client: Pick<SuiGrpcClient, 'network'>) {
  if (client.network !== 'testnet') throw new Error('Chỉ hỗ trợ Sui Testnet.');
}
function adapter(client: SuiGrpcClient, owner = '0x1') {
  assertTestnet(client);
  return client.$extend(deepbook({ address: owner })).deepbook;
}
export async function verifyMarket(client: SuiGrpcClient, market: MarketDefinition = MARKET) {
  const db = adapter(client);
  const [{ response }, pool] = await Promise.all([
    client.ledgerService.getServiceInfo({}),
    db.getPoolIdByAssets(market.base.type, market.quote.type),
  ]);
  if (
    response.chain !== 'testnet' ||
    normalizeSuiAddress(pool) !== normalizeSuiAddress(market.pool)
  ) {
    throw new Error('Network hoặc pool không khớp allowlist Testnet.');
  }
  return db;
}
export async function readMarket(client: SuiGrpcClient, market: MarketDefinition = MARKET) {
  const db = await verifyMarket(client, market);
  const [book, params] = await Promise.all([
    db.getLevel2TicksFromMid(market.key, 8),
    db.poolBookParams(market.key),
  ]);
  return { book, params, updatedAt: Date.now() };
}
export type MarketSnapshot = Awaited<ReturnType<typeof readMarket>>;
export type SwapQuote = {
  marketId: MarketId;
  owner: string;
  side: Side;
  amount: bigint;
  output: bigint;
  minimum: bigint;
  deepFee: bigint;
  inputRemainder: bigint;
  expiresAt: number;
};
export function minimumOutput(output: bigint, bps: number) {
  if (!Number.isInteger(bps) || bps < 1 || bps > 100)
    throw new Error('Trượt giá phải từ 0,01% đến 1%.');
  const minimum = (output * BigInt(10000 - bps)) / 10000n;
  if (minimum <= 0n) throw new Error('Không đủ thanh khoản cho số lượng này.');
  return minimum;
}
export function assertFresh(
  quote: SwapQuote,
  owner: string,
  now = Date.now(),
  marketId: MarketId = MARKET.key,
) {
  if (
    quote.owner !== owner ||
    (quote.marketId ?? MARKET.key) !== marketId ||
    now >= quote.expiresAt
  )
    throw new Error('Quote hết hạn hoặc tài khoản đã đổi. Lấy quote mới.');
}

export type PriceImpactEstimate = {
  basisPoints: bigint;
  referencePrice: string;
  sourceUpdatedAt: number;
};

type Fraction = { numerator: bigint; denominator: bigint };

function decimalFraction(value: number): Fraction {
  if (!Number.isFinite(value) || value <= 0) throw new Error('Giá tham chiếu không hợp lệ.');
  const [coefficient, exponentText] = value.toString().toLowerCase().split('e');
  const exponent = Number(exponentText ?? 0);
  const [whole = '0', fraction = ''] = (coefficient ?? '').split('.');
  let numerator = BigInt(`${whole}${fraction}`);
  let denominator = 10n ** BigInt(fraction.length);
  if (exponent > 0) numerator *= 10n ** BigInt(exponent);
  if (exponent < 0) denominator *= 10n ** BigInt(-exponent);
  return { numerator, denominator };
}

function formatFraction(value: Fraction, decimals: number) {
  const scale = 10n ** BigInt(decimals);
  const rounded = (value.numerator * scale + value.denominator / 2n) / value.denominator;
  return formatUnits(rounded, decimals);
}

export function estimatePriceImpact(
  quote: SwapQuote,
  market: MarketSnapshot,
  marketDefinition: MarketDefinition = MARKET,
): PriceImpactEstimate | null {
  const bestBid = market.book.bid_prices[0];
  const bestAsk = market.book.ask_prices[0];
  if (
    bestBid === undefined ||
    bestAsk === undefined ||
    bestBid <= 0 ||
    bestAsk <= 0 ||
    bestAsk < bestBid
  )
    return null;

  const inputSpent = quote.amount - quote.inputRemainder;
  if (inputSpent <= 0n || quote.output <= 0n) return null;
  const baseAmount = quote.side === 'sell' ? inputSpent : quote.output;
  const quoteAmount = quote.side === 'sell' ? quote.output : inputSpent;
  const execution: Fraction = {
    numerator: quoteAmount * 10n ** BigInt(marketDefinition.base.decimals),
    denominator: baseAmount * 10n ** BigInt(marketDefinition.quote.decimals),
  };
  if (execution.denominator <= 0n) return null;

  const bid = decimalFraction(bestBid);
  const ask = decimalFraction(bestAsk);
  const reference: Fraction = {
    numerator: bid.numerator * ask.denominator + ask.numerator * bid.denominator,
    denominator: 2n * bid.denominator * ask.denominator,
  };
  const referenceTimesExecution = reference.numerator * execution.denominator;
  const executionTimesReference = execution.numerator * reference.denominator;
  const adverseDifference =
    quote.side === 'sell'
      ? referenceTimesExecution - executionTimesReference
      : executionTimesReference - referenceTimesExecution;
  const scaledDifference = adverseDifference * 10_000n;
  const basisPoints =
    scaledDifference > 0n
      ? (scaledDifference + referenceTimesExecution - 1n) / referenceTimesExecution
      : scaledDifference / referenceTimesExecution;

  return {
    basisPoints,
    referencePrice: formatFraction(reference, 8),
    sourceUpdatedAt: market.updatedAt,
  };
}

export async function quoteSwap(
  client: SuiGrpcClient,
  owner: string,
  side: Side,
  value: string,
  bps: number,
  marketId: MarketId = MARKET.key,
): Promise<SwapQuote> {
  const market = getMarket(marketId);
  await verifyMarket(client, market);
  const db = adapter(client, owner);
  const inputCoin = side === 'sell' ? market.base : market.quote;
  const amount = parseUnits(value, inputCoin.decimals);
  const tx = new Transaction();
  tx.setSender(owner);
  tx.add(
    side === 'sell'
      ? db.deepBook.getQuoteQuantityOut(market.key, amount)
      : db.deepBook.getBaseQuantityOut(market.key, amount),
  );
  tx.add(db.deepBook.poolBookParams(market.key));
  const result = await client.core.simulateTransaction({
    transaction: tx,
    include: { commandResults: true },
  });
  if (result.FailedTransaction) {
    let missingOpposingLiquidity = false;
    try {
      const book = await db.getLevel2TicksFromMid(market.key, 8);
      missingOpposingLiquidity =
        side === 'sell' ? book.bid_prices.length === 0 : book.ask_prices.length === 0;
    } catch {
      // Keep the simulation error when the bounded book read is unavailable.
    }
    if (missingOpposingLiquidity) {
      throw new Error('Pool chưa có thanh khoản phù hợp ở phía đối ứng.');
    }
    throw new Error('Không thể lấy quote DeepBook.');
  }
  const values = result.commandResults[0]!.returnValues.map((value) =>
    BigInt(bcs.U64.parse(value.bcs)),
  );
  const params = result.commandResults[1]!.returnValues.map((value) =>
    BigInt(bcs.U64.parse(value.bcs)),
  );
  const lotSize = params[1];
  const minSize = params[2];
  if (!lotSize || !minSize) throw new Error('Không đọc được lot size hoặc minimum size của pool.');
  const inputRemainder = values[side === 'sell' ? 0 : 1]!;
  if (inputRemainder > amount) throw new Error('Quote DeepBook trả về số dư đầu vào không hợp lệ.');
  const output = values[side === 'sell' ? 1 : 0]!;
  if (output === 0n || inputRemainder === amount) {
    throw new Error('Pool chưa có thanh khoản phù hợp ở phía đối ứng.');
  }
  const baseAmount = side === 'sell' ? amount - inputRemainder : output;
  if (baseAmount < minSize || baseAmount % lotSize !== 0n) {
    throw new Error(
      side === 'sell'
        ? `Số lượng ${market.base.symbol} không khớp lot size hoặc nhỏ hơn minimum size của pool.`
        : `Lượng ${market.base.symbol} nhận không khớp lot size hoặc nhỏ hơn minimum size của pool.`,
    );
  }
  return {
    marketId,
    owner,
    side,
    amount,
    output,
    minimum: minimumOutput(output, bps),
    deepFee: values[2]!,
    inputRemainder,
    expiresAt: Date.now() + QUOTE_TTL,
  };
}

export function buildSwap(client: SuiGrpcClient, quote: SwapQuote) {
  const db = adapter(client, quote.owner);
  const market = getMarket(quote.marketId ?? MARKET.key);
  const tx = new Transaction();
  tx.setSender(quote.owner);
  tx.setGasBudget(GAS_BUDGET);
  const args = {
    poolKey: market.key,
    amount: quote.amount,
    deepAmount: quote.deepFee,
    minOut: quote.minimum,
  };
  const coins = tx.add(
    quote.side === 'sell'
      ? db.deepBook.swapExactBaseForQuote(args)
      : db.deepBook.swapExactQuoteForBase(args),
  );
  tx.transferObjects([...coins], quote.owner);
  return tx;
}

export async function prepareSwap(client: SuiGrpcClient, quote: SwapQuote) {
  const market = getMarket(quote.marketId ?? MARKET.key);
  assertFresh(quote, quote.owner, Date.now(), market.key);
  await verifyMarket(client, market);
  const inputCoin = quote.side === 'sell' ? market.base : market.quote;
  const inputType = inputCoin.type;
  const [input, gas, fee] = await Promise.all([
    client.core.getBalance({ owner: quote.owner, coinType: inputType }),
    client.core.getBalance({ owner: quote.owner }),
    client.core.getBalance({ owner: quote.owner, coinType: market.fee.type }),
  ]);
  const inputAndFee = inputType === market.fee.type ? quote.amount + quote.deepFee : quote.amount;
  const inputShort = BigInt(input.balance.balance) < inputAndFee;
  const gasShort =
    BigInt(gas.balance.balance) <
    GAS_BUDGET + (inputType === testnetCoins.SUI!.type ? quote.amount : 0n);
  if (inputShort || gasShort) {
    throw new Error('Thiếu token đầu vào hoặc SUI dự phòng gas (0,1 SUI).');
  }
  if (inputType !== market.fee.type && BigInt(fee.balance.balance) < quote.deepFee)
    throw new Error('Thiếu DEEP Testnet để trả phí giao dịch.');
  const tx = buildSwap(client, quote);
  const bytes = await tx.build({ client });
  const result = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (result.FailedTransaction)
    throw new Error('Mô phỏng thất bại: kiểm tra số dư, thanh khoản và lấy quote mới.');
  const costs = result.Transaction.effects!.gasUsed;
  const gasEstimate =
    BigInt(costs.computationCost) + BigInt(costs.storageCost) - BigInt(costs.storageRebate);
  assertFresh(quote, quote.owner, Date.now(), market.key);
  return {
    transaction: Transaction.from(bytes),
    digest: await Transaction.from(bytes).getDigest(),
    gasEstimate: gasEstimate > 0n ? gasEstimate : 0n,
  };
}
