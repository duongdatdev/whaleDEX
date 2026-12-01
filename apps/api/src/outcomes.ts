import { outcomeMarketSchema, outcomesSchema, type OutcomeMarket } from '@whaledex/shared';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { parseBody } from './wallet-session.js';
import { serviceError } from './sessions.js';

export const outcomeFixtures: OutcomeMarket[] = [
  {
    id: 'price',
    chances: [38, 44, 41, 50, 48, 57, 61],
    volume: 18240,
    interest: 7650,
    category: 'Crypto',
    title: 'SUI đóng cửa trên 3 DBUSDC?',
    unit: 'DBUSDC',
    initial: '2,85',
    close: '3,12',
    target: '3,00',
    yes: true,
    rule: 'Giá đóng cửa mẫu phải lớn hơn 3 DBUSDC.',
  },
  {
    id: 'volume',
    chances: [57, 60, 54, 49, 51, 46, 42],
    volume: 9600,
    interest: 8200,
    category: 'DeFi',
    title: 'Khối lượng Spot đạt 50.000 SUI?',
    unit: 'SUI',
    initial: '36.400',
    close: '48.600',
    target: '50.000',
    yes: false,
    rule: 'Tổng lượng SUI khớp mẫu phải đạt ít nhất 50.000 SUI.',
  },
  {
    id: 'validators',
    chances: [55, 56, 62, 60, 65, 69, 72],
    volume: 4320,
    interest: 2800,
    category: 'Mạng Sui',
    title: 'Có ít nhất 12 validator hoạt động?',
    unit: 'validator',
    initial: '10',
    close: '12',
    target: '12',
    yes: true,
    rule: 'Đếm validator mẫu khi kết thúc phiên.',
  },
];
export function registerOutcomes(app: FastifyInstance) {
  app.get('/v1/demo/outcomes', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { category } = parseBody(
      z.object({ category: z.string().max(100).optional() }),
      request.query,
    );
    return outcomesSchema.parse({
      mode: 'sandbox',
      markets: outcomeFixtures.filter((market) => !category || market.category === category),
    });
  });
  app.get<{ Params: { id: string } }>('/v1/demo/outcomes/:id', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const market = outcomeFixtures.find((market) => market.id === request.params.id);
    if (!market) throw serviceError(404, 'Sandbox market unavailable');
    return outcomeMarketSchema.parse(market);
  });
}
