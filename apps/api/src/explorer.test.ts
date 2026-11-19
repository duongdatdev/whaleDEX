import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { registerExplorerRoutes } from './explorer.js';
it('bounds checkpoint lookups and redacts provider errors', async () => {
  const checkpoint = vi.fn().mockRejectedValue(new Error('secret'));
  const app = Fastify();
  registerExplorerRoutes(app, { checkpoints: async () => [], checkpoint });
  try {
    expect((await app.inject('/v1/explorer/checkpoints')).json()).toMatchObject({
      network: 'testnet',
      scope: 'recent-checkpoints',
      checkpoints: [],
    });
    expect((await app.inject('/v1/explorer/checkpoints/18446744073709551616')).statusCode).toBe(
      400,
    );
    expect(checkpoint).not.toHaveBeenCalled();
    const response = await app.inject('/v1/explorer/checkpoints/1');
    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('secret');
  } finally {
    await app.close();
  }
});
