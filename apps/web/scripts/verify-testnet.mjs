import {
  marketAssetSymbols,
  marketBookResponseSchema,
  marketCatalogResponseSchema,
  marketCandlesResponseSchema,
  marketReferenceResponseSchema,
  marketTradesResponseSchema,
} from '@whaledex/shared';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { deepbook, testnetCoins, testnetPools, testnetPackageIds } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress, normalizeStructTag } from '@mysten/sui/utils';
import { readWithProviders, parseProviders, VerificationError } from './read-providers.mjs';

async function verify(url, signal, owner) {
  const client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: url,
    timeout: 10000,
    fetch: (input, init) =>
      fetch(input, {
        ...init,
        signal: AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]),
      }),
  });
  const { response } = await client.ledgerService.getServiceInfo({});
  if (response.chain !== 'testnet') throw new VerificationError('NETWORK_MISMATCH');
  const { response: packageResponse } = await client.movePackageService.getPackage({
    packageId: testnetPackageIds.DEEPBOOK_PACKAGE_ID,
  });
  const pkg = packageResponse.package;
  if (
    !pkg?.originalId ||
    normalizeSuiAddress(pkg.storageId) !==
      normalizeSuiAddress(testnetPackageIds.DEEPBOOK_PACKAGE_ID)
  )
    throw new VerificationError('PACKAGE_MISMATCH');
  const db = client.$extend(deepbook({ address: owner ?? '0x1' })).deepbook;
  const coins = [];
  for (const symbol of ['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC']) {
    const coin = testnetCoins[symbol];
    const { coinMetadata } = await client.core.getCoinMetadata({ coinType: coin.type });
    if (!coinMetadata || 10 ** coinMetadata.decimals !== coin.scalar)
      throw new VerificationError('COIN_DECIMALS_MISMATCH');
    coins.push({
      symbol,
      type: coin.type,
      metadata: { symbol: coinMetadata.symbol, name: coinMetadata.name },
      decimals: coinMetadata.decimals,
      ...(owner
        ? {
            balance: (await client.core.getBalance({ owner, coinType: coin.type })).balance.balance,
          }
        : {}),
    });
  }
  const pools = [];
  for (const key of Object.keys(marketAssetSymbols)) {
    const pool = testnetPools[key];
    const registryId = await db.getPoolIdByAssets(
      testnetCoins[pool.baseCoin].type,
      testnetCoins[pool.quoteCoin].type,
    );
    if (normalizeSuiAddress(registryId) !== normalizeSuiAddress(pool.address))
      throw new VerificationError('POOL_MISMATCH');
    const { object } = await client.core.getObject({ objectId: pool.address });
    const expectedType = `${pkg.originalId}::pool::Pool<${testnetCoins[pool.baseCoin].type},${testnetCoins[pool.quoteCoin].type}>`;
    if (normalizeStructTag(object.type) !== normalizeStructTag(expectedType))
      throw new VerificationError('POOL_TYPE_MISMATCH');
    const book = await db.getLevel2TicksFromMid(key, 5);
    const params = await db.poolBookParams(key);
    const rules = {
      tickSize: String(params.tickSize),
      lotSize: String(params.lotSize),
      minSize: String(params.minSize),
    };
    if (Object.values(rules).some((value) => !Number.isFinite(Number(value)) || Number(value) <= 0))
      throw new VerificationError('POOL_RULES_INVALID');
    const quotes = [];
    for (const side of ['sell', 'buy']) {
      const tx = new Transaction();
      tx.setSender(owner ?? '0x1');
      const inputSymbol = side === 'sell' ? pool.baseCoin : pool.quoteCoin;
      const amount = BigInt(testnetCoins[inputSymbol].scalar) * (inputSymbol === 'DEEP' ? 20n : 2n);
      tx.add(
        side === 'sell'
          ? db.deepBook.getQuoteQuantityOut(key, amount)
          : db.deepBook.getBaseQuantityOut(key, amount),
      );
      const res = await client.core.simulateTransaction({
        transaction: tx,
        include: { commandResults: true },
      });
      if (res.FailedTransaction) {
        const emptyBook = book.bid_prices.length === 0 && book.ask_prices.length === 0;
        quotes.push({
          side,
          inputSymbol,
          amount: String(amount),
          status: emptyBook ? 'no_liquidity' : 'simulation_failed',
          reason: emptyBook ? 'empty_order_book' : 'simulation_failed',
        });
        continue;
      }
      const [baseOut, quoteOut, deepFee] = res.commandResults[0].returnValues.map((v) =>
        bcs.U64.parse(v.bcs),
      );
      quotes.push({
        side,
        inputSymbol,
        amount: String(amount),
        baseOut,
        quoteOut,
        deepFee,
        status: BigInt(side === 'sell' ? quoteOut : baseOut) > 0n ? 'quoted' : 'no_liquidity',
      });
    }
    pools.push({
      key,
      ...pool,
      objectType: object.type,
      registryMatched: true,
      rules,
      book: {
        bids: book.bid_prices.length,
        asks: book.ask_prices.length,
        liquidity: book.bid_prices.length + book.ask_prices.length > 0 ? 'observed' : 'empty',
      },
      quotes,
    });
  }
  return {
    chain: response.chain,
    checkpoint: String(response.checkpointHeight),
    packages: {
      storageId: pkg.storageId,
      originalId: pkg.originalId,
      version: String(pkg.version),
      registryId: testnetPackageIds.REGISTRY_ID,
    },
    coins,
    pools,
    funding: owner
      ? coins.every((c) => BigInt(c.balance) > 0n)
        ? 'nonzero_balances_not_trade_guarantee'
        : 'missing_tokens'
      : 'wallet_not_supplied',
  };
}

async function verifyApi(markets) {
  const origin =
    process.env.SUI_VERIFY_API_URL ??
    process.env.API_ORIGIN ??
    process.env.NEXT_PUBLIC_API_URL ??
    'http://127.0.0.1:3001';
  const checks = [];
  const read = async (market, resource, schema, suffix = '') => {
    const url = new URL(`/v1/markets/${market}/${resource}${suffix}`, origin);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!response.ok) {
        checks.push({ market, resource, status: 'unavailable', reason: `http_${response.status}` });
        return;
      }
      const parsed = schema.parse(await response.json());
      const data = parsed.data;
      const empty = Array.isArray(data) && data.length === 0;
      checks.push({
        market,
        resource,
        status: parsed.status,
        sourceUpdatedAt: parsed.sourceUpdatedAt,
        ...(resource === 'book'
          ? {
              bids: data?.bids.length ?? null,
              asks: data?.asks.length ?? null,
              liquidity: data && data.bids.length + data.asks.length ? 'observed' : 'empty',
            }
          : { records: data?.length ?? null, ...(empty ? { condition: 'empty' } : {}) }),
      });
    } catch (error) {
      checks.push({
        market,
        resource,
        status: 'unavailable',
        reason: error?.name === 'ZodError' ? 'invalid_response' : 'connection_or_timeout',
      });
    }
  };
  const catalogUrl = new URL('/v1/markets', origin);
  let catalog;
  try {
    const response = await fetch(catalogUrl, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error(`http_${response.status}`);
    catalog = marketCatalogResponseSchema.parse(await response.json());
  } catch (error) {
    return {
      origin,
      catalog: {
        status: 'unavailable',
        reason: error?.message?.startsWith('http_')
          ? error.message
          : 'connection_or_invalid_response',
      },
      checks,
      ready: false,
    };
  }
  for (const market of markets) {
    await Promise.all([
      read(market, 'book', marketBookResponseSchema),
      read(market, 'trades', marketTradesResponseSchema, '?limit=15'),
      read(market, 'candles', marketCandlesResponseSchema, '?interval=1m&limit=120'),
      read(market, 'reference', marketReferenceResponseSchema),
    ]);
  }
  return {
    origin,
    catalog: {
      status: catalog.status,
      markets: catalog.markets.length,
      expectedMarkets: markets.length,
      complete: catalog.markets.length === markets.length,
    },
    checks,
    ready:
      catalog.status === 'verified' &&
      catalog.markets.length === markets.length &&
      checks.every((check) => check.status !== 'unavailable'),
  };
}

try {
  const owner = process.env.SUI_TESTNET_ADDRESS;
  if (owner && !isValidSuiAddress(owner)) throw new VerificationError('INVALID_WALLET_ADDRESS');
  const providers = parseProviders(process.env.SUI_VERIFY_URLS);
  const report = await readWithProviders(providers, (url, signal) => verify(url, signal, owner));
  const api = await verifyApi(Object.keys(marketAssetSymbols));
  const tradingReady = Boolean(
    report.result?.pools.every((pool) => pool.quotes.every((quote) => quote.status === 'quoted')),
  );
  const passed = Boolean(report.result && api.ready && tradingReady);
  console.log(
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        readOnly: true,
        ...report,
        api,
        tradingReady,
        passed,
      },
      null,
      2,
    ),
  );
  if (!passed) process.exitCode = 1;
} catch (error) {
  console.error(
    JSON.stringify({
      status: 'failed',
      code: error instanceof VerificationError ? error.message : 'VERIFICATION_FAILED',
    }),
  );
  process.exitCode = 1;
}
