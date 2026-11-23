import { portfolioWalletSchema, type PortfolioWallet } from '@whaledex/shared';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { parseBody } from './wallet-session.js';
import { serviceError } from './sessions.js';

export type PortfolioDependencies = { loadPortfolio?: (owner: string) => Promise<PortfolioWallet> };
export function registerPortfolio(app: FastifyInstance, { loadPortfolio }: PortfolioDependencies) {
  app.get('/v1/portfolio', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { address } = parseBody(
      z.object({ address: z.string().regex(/^0x[a-f0-9]{64}$/) }),
      request.query,
    );
    if (!loadPortfolio) throw serviceError(503, 'Portfolio provider unavailable');
    try {
      const wallet = portfolioWalletSchema.parse(await loadPortfolio(address));
      if (wallet.owner !== address) throw new Error('Mismatched owner');
      return wallet;
    } catch {
      throw serviceError(503, 'Portfolio provider unavailable');
    }
  });
}
