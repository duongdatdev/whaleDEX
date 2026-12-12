import Image from 'next/image';
import type { PredictUnderlying } from '../lib/predict-live';

// CC0 assets from https://github.com/spothq/cryptocurrency-icons/tree/master/svg/color
const logos = { BTC: '/coins/btc.svg', ETH: '/coins/eth.svg' } satisfies Record<
  PredictUnderlying,
  string
>;

export function PredictAssetIcon({
  symbol,
  size = 20,
}: {
  symbol: PredictUnderlying;
  size?: number;
}) {
  return (
    <Image
      src={logos[symbol]}
      alt=""
      width={size}
      height={size}
      unoptimized
      style={{ verticalAlign: 'middle', flexShrink: 0 }}
    />
  );
}
