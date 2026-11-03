import { z } from 'zod';
import type { SpotTrade } from './spot-market-data';

const price = z.number().finite().positive();
export const priceAlertDirection = z.enum(['above', 'below']);
export const priceAlertList = z.array(
  z.object({
    id: z.string(),
    direction: priceAlertDirection,
    target: price,
    createdAt: z.number().positive(),
    hit: z.object({ time: z.number().positive(), price }).optional(),
  }),
);

export type PriceAlert = z.infer<typeof priceAlertList>[number];

export function checkPriceAlerts(alerts: PriceAlert[], trades: SpotTrade[]): PriceAlert[] {
  const chronological = [...trades].sort((a, b) => a.time - b.time);
  return alerts.map((alert) => {
    if (alert.hit) return alert;

    const match = chronological.find(
      (trade) =>
        trade.time >= alert.createdAt &&
        (alert.direction === 'above' ? trade.price >= alert.target : trade.price <= alert.target),
    );

    return match ? { ...alert, hit: { time: match.time, price: match.price } } : alert;
  });
}
