import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { registerExplorerRoutes } from './explorer.js';
it('bounds checkpoint lookups and redacts provider errors', async () => {
  const checkpoint = vi.fn().mockRejectedValue(new Error('secret'));
  const app = Fastify();
  registerExplorerRoutes(app, {
    transaction: async () => {
      throw new Error();
    },
    wallet: async () => {
      throw new Error();
    },
    checkpoints: async () => [],
    checkpoint,
  });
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

it('rejects malformed wallet and digest identifiers before any lookup', async () => {
  const lookup = vi.fn().mockRejectedValue(new Error('unused'));
  const app = Fastify();
  registerExplorerRoutes(app, {
    checkpoints: async () => [],
    checkpoint: lookup,
    transaction: lookup,
    wallet: lookup,
  });
  try {
    expect((await app.inject('/v1/explorer/wallet/0x1')).statusCode).toBe(400);
    expect((await app.inject('/v1/explorer/transaction/TX-DEMO-1')).statusCode).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
