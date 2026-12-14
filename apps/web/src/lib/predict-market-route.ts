import type { PredictUnderlying } from './predict-live';

export type PredictMarketRoute = {
  marketId: string;
  underlying: PredictUnderlying;
  expiryMs: bigint;
  strike: number;
  backHref: string;
};

type SearchParams = Record<string, string | string[] | undefined>;

const single = (params: SearchParams, key: string) =>
  typeof params[key] === 'string' ? params[key] : undefined;

export function parsePredictMarketRoute(
  marketId: string,
  params: SearchParams,
): PredictMarketRoute | null {
  if (!/^0x[\da-f]{1,64}$/i.test(marketId)) return null;
  const underlying = single(params, 'underlying');
  const expiry = single(params, 'expiry');
  const strikeValue = single(params, 'strike');
  if ((underlying !== 'BTC' && underlying !== 'ETH') || !expiry || !/^\d{10,16}$/.test(expiry))
    return null;
  const expiryMs = BigInt(expiry);
  if (expiryMs > 8_640_000_000_000_000n) return null;
  if (!strikeValue || !/^\d+(?:\.\d+)?$/.test(strikeValue)) return null;
  const strike = Number(strikeValue);
  if (!Number.isFinite(strike) || strike <= 0) return null;

  const backParams = new URLSearchParams();
  const view = single(params, 'view');
  const asset = single(params, 'asset');
  const sort = single(params, 'sort');
  const query = single(params, 'q');
  if (view === 'crypto' || view === 'overview') backParams.set('view', view);
  if (asset === 'BTC' || asset === 'ETH') backParams.set('asset', asset);
  if (sort === 'expiry' || sort === 'strike') backParams.set('sort', sort);
  if (query) backParams.set('q', query.slice(0, 120));

  return {
    marketId,
    underlying,
    expiryMs,
    strike,
    backHref:
      single(params, 'from') === 'watchlist'
        ? '/outcomes/watchlist'
        : '/outcomes' + (backParams.size ? `?${backParams}` : ''),
  };
}
