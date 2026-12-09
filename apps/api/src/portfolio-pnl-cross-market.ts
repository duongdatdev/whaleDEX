import type { PnlMark } from './portfolio-pnl-marks.js';
import type { PnlFill, PnlMarket } from './portfolio-pnl.js';
import {
  accountAssetDecimals,
  marketAssetSymbols,
  type AccountAssetSymbol,
} from '@whaledex/shared';

type Asset = AccountAssetSymbol;
type PositionAsset = Exclude<Asset, 'DBUSDC'>;
type Lot = { units: bigint; basis: bigint | null };
const precision = Object.fromEntries(
  Object.entries(accountAssetDecimals).map(([asset, decimals]) => [asset, 10n ** BigInt(decimals)]),
) as Record<Asset, bigint>;
const pairs = marketAssetSymbols as Record<PnlMarket, readonly [PositionAsset, Asset]>;
const positionAssets: readonly PositionAsset[] = ['SUI', 'DEEP', 'DBUSDT', 'WAL', 'DBTC'];
type ManagerTransfer = {
  time: number;
  deltas: Partial<Record<Asset, string>>;
};

function valueInQuote(asset: Asset, units: bigint, mark: PnlMark | undefined) {
  if (units === 0n || asset === 'DBUSDC') return units;
  const value =
    mark?.pricesE9?.[asset] ??
    (asset === 'SUI' ? mark?.suiPriceE9 : asset === 'DEEP' ? mark?.deepPriceE9 : null);
  return value ? (units * BigInt(value)) / (precision[asset] * 1000n) : null;
}

function takeBasis(lots: Lot[], units: bigint) {
  let basis = 0n;
  let unknown = false;
  while (units > 0n && lots.length) {
    const lot = lots[0]!;
    const taken = units < lot.units ? units : lot.units;
    if (lot.basis === null) unknown = true;
    else {
      const share = taken === lot.units ? lot.basis : (lot.basis * taken) / lot.units;
      lot.basis -= share;
      basis += share;
    }
    lot.units -= taken;
    units -= taken;
    if (!lot.units) lots.shift();
  }
  return unknown || units > 0n ? null : basis;
}

function display(raw: bigint | null) {
  if (
    raw === null ||
    raw > BigInt(Number.MAX_SAFE_INTEGER) ||
    raw < BigInt(Number.MIN_SAFE_INTEGER)
  )
    return null;
  return Number(raw) / 1_000_000;
}

/** Spot FIFO within one selected BalanceManager. Inventory movement outside its observed fills is a coverage gap. */
export function calculateCrossMarketPortfolioPnl({
  fills,
  balances,
  marks,
  snapshotAt,
  mayBeTruncated,
  inventoryMovementUncertain = false,
  transfers = [],
}: {
  fills: readonly PnlFill[];
  balances: Partial<Record<Asset, bigint>>;
  marks: ReadonlyMap<number, PnlMark>;
  snapshotAt: number;
  mayBeTruncated: boolean;
  inventoryMovementUncertain?: boolean;
  transfers?: readonly ManagerTransfer[];
}) {
  const lots: Record<PositionAsset, Lot[]> = { SUI: [], DEEP: [], DBUSDT: [], WAL: [], DBTC: [] };
  const unknownAssets = new Set<PositionAsset>();
  let realized = 0n;
  let realizedUnknown = mayBeTruncated;
  let unpricedFees = 0;
  let transferBasisUnknown = false;
  const realizedSeries: { time: number; value: number }[] = [];
  const ordered = [...fills].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  const movements = [...transfers].sort((a, b) => a.time - b.time);
  let nextMovement = 0;
  function applyTransfers(through: number) {
    while (nextMovement < movements.length && movements[nextMovement]!.time <= through) {
      const transfer = movements[nextMovement++]!;
      for (const asset of positionAssets) {
        // Activity deltas are from the wallet's side of the BalanceManager transfer.
        const units = -BigInt(transfer.deltas[asset] ?? '0');
        if (units > 0n) {
          const basis = valueInQuote(asset, units, marks.get(transfer.time));
          lots[asset].push({ units, basis });
          if (basis === null) {
            transferBasisUnknown = true;
            unknownAssets.add(asset);
          }
        } else if (units < 0n && takeBasis(lots[asset], -units) === null) {
          transferBasisUnknown = true;
          unknownAssets.add(asset);
        }
      }
    }
  }
  for (const fill of ordered) {
    applyTransfers(fill.time);
    const previousRealized = realized;
    const [base, quote] = pairs[fill.market];
    const baseUnits = BigInt(fill.baseRaw);
    const quoteUnits = BigInt(fill.quoteRaw);
    const fee = BigInt(fill.feeRaw);
    const [outgoing, incoming] = fill.side === 'buy' ? [quote, base] : [base, quote];
    const [sent, got] = fill.side === 'buy' ? [quoteUnits, baseUnits] : [baseUnits, quoteUnits];
    const spent = sent + (fill.feeAsset === outgoing ? fee : 0n);
    const received = got - (fill.feeAsset === incoming ? fee : 0n);
    const mark = marks.get(fill.time);
    // DBUSDC-quoted trades already supply the exact cash value; the cross pair needs a synchronized SUI mark.
    const gross = valueInQuote(quote, quoteUnits, mark);
    if (outgoing !== 'DBUSDC') {
      const basis = takeBasis(lots[outgoing], spent);
      const proceeds = incoming === 'DBUSDC' ? received : gross;
      if (basis === null || proceeds === null) {
        realizedUnknown = true;
        unknownAssets.add(outgoing);
      } else {
        realized += proceeds - basis;
      }
    }
    if (incoming !== 'DBUSDC') {
      const basis = outgoing === 'DBUSDC' ? spent : gross;
      if (received <= 0n || basis === null) unknownAssets.add(incoming);
      if (received > 0n) lots[incoming].push({ units: received, basis });
    }
    if (fee > 0n && fill.feeAsset !== outgoing && fill.feeAsset !== incoming) {
      if (fill.feeAsset === 'DBUSDC') {
        realized -= fee;
      } else {
        const feeValue = valueInQuote(fill.feeAsset, fee, mark);
        const feeBasis = takeBasis(lots[fill.feeAsset], fee);
        if (feeValue === null) unpricedFees++;
        // Fee-asset disposal gain (value − basis) and trading expense (−value) net to −basis.
        if (feeBasis === null || feeValue === null) {
          realizedUnknown = true;
          if (feeBasis === null) unknownAssets.add(fill.feeAsset);
        } else {
          realized -= feeBasis;
        }
      }
    }
    const point = display(realized);
    if (realized !== previousRealized && !realizedUnknown && point !== null)
      realizedSeries.push({ time: fill.time, value: point });
  }
  let totalBasis = 0n;
  applyTransfers(snapshotAt);
  let inventoryUnknown = mayBeTruncated || inventoryMovementUncertain || transferBasisUnknown;
  for (const asset of positionAssets) {
    if (balances[asset] === undefined) {
      inventoryUnknown = true;
      unknownAssets.add(asset);
    }
    const units = lots[asset].reduce((sum, lot) => sum + lot.units, 0n);
    if ((balances[asset] ?? 0n) !== units || lots[asset].some((lot) => lot.basis === null)) {
      inventoryUnknown = true;
      unknownAssets.add(asset);
    }
    totalBasis += lots[asset].reduce((sum, lot) => sum + (lot.basis ?? 0n), 0n);
  }
  const mark = marks.get(snapshotAt);
  const valuedAssets = positionAssets.map((asset) =>
    balances[asset] === undefined ? null : valueInQuote(asset, balances[asset]!, mark),
  );
  const riskyValue = valuedAssets.some((value) => value === null)
    ? null
    : valuedAssets.reduce((sum, value) => sum! + value!, 0n);
  return {
    realized: display(realizedUnknown || inventoryUnknown ? null : realized),
    unrealized: display(inventoryUnknown || riskyValue === null ? null : riskyValue - totalBasis),
    currentValue: display(
      riskyValue === null || balances.DBUSDC === undefined ? null : riskyValue + balances.DBUSDC,
    ),
    realizedSeries: realizedUnknown || inventoryUnknown ? [] : realizedSeries,
    coverage: {
      observedFills: ordered.length,
      mayBeTruncated,
      outsideTransfersKnown: false as const,
      unsupportedMarkets: [],
      unknownBasisAssets: [...unknownAssets],
      unpricedFees,
      complete: false,
      reasons: [
        ...(!mayBeTruncated ? [] : ['Fill history is incomplete.']),
        'FIFO cost basis covers verified fills for this account; outside inventory movements may affect the result.',
        ...(inventoryMovementUncertain
          ? ['Manager token transfers have no verified starting basis.']
          : []),
        ...(!unknownAssets.size
          ? []
          : ['Some inventory or disposals lack reconciled FIFO cost basis.']),
        ...(!unpricedFees ? [] : ['Some fees have no verified historical DBUSDC conversion.']),
        ...(riskyValue !== null
          ? []
          : ['Current prices are missing or stale for one or more assets.']),
      ],
    },
  };
}
