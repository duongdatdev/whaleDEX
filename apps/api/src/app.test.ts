import { expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { suiNetworksResponseSchema, suiReadinessSchema } from '@whaledex/shared';
import { createStorageRuntime } from './storage-runtime.js';

it('reports a failed RPC probe and recovery without logging client or provider secrets', async () => {
  const lines: string[] = [];
  const secret = 'private-provider-token';
  const checkSui = vi.fn().mockRejectedValueOnce(new Error(secret)).mockResolvedValue({
    status: 'ok',
    network: 'testnet',
    checkpoint: '42',
  });
  const app = buildApp(
    {
      logger: {
        stream: {
          write: (line: string) => {
            lines.push(line);
          },
        },
      },
    },
    { defaultNetwork: 'testnet' },
    { checkSui, storageStatus: () => 'ready' },
  );
  app.post('/probe/:owner', async () => {
    throw new Error(secret);
  });
  try {
    const failure = await app.inject({
      url: '/probe/' + secret + '?key=' + secret,
      method: 'POST',
      headers: { authorization: secret, 'request-id': secret },
      payload: { signature: secret, seed: secret },
    });
    expect(failure.statusCode).toBe(500);
    expect(failure.body).not.toContain(secret);
    expect((await app.inject('/ready?key=' + secret)).statusCode).toBe(503);
    expect((await app.inject('/health')).statusCode).toBe(200);
    expect((await app.inject('/ready/application')).statusCode).toBe(200);
    expect(lines.join('')).not.toContain(secret);
    expect(lines.map((line) => JSON.parse(line))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'api_unavailable',
          route: '/probe/:owner',
          statusCode: 500,
        }),
        expect.objectContaining({
          event: 'sui_readiness',
          code: 'SUI_UNAVAILABLE',
          latencyMs: expect.any(Number),
        }),
        expect.objectContaining({ event: 'sui_readiness', status: 'ok' }),
      ]),
    );
  } finally {
    await app.close();
  }
});

it('keeps liveness and public catalog independent of the upstream readiness check', async () => {
  const checkSui = vi
    .fn()
    .mockResolvedValue({ status: 'unavailable', network: 'testnet', code: 'SUI_UNAVAILABLE' });
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet', grpcUrl: 'https://provider.example/private-key' },
    { checkSui },
  );
  try {
    expect((await app.inject('/health')).statusCode).toBe(200);
    const catalog = await app.inject('/v1/networks');
    expect(catalog.body).not.toContain('private-key');
    expect(checkSui).not.toHaveBeenCalled();
    const response = await app.inject('/ready');
    expect(response.statusCode).toBe(503);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(suiReadinessSchema.parse(response.json()).status).toBe('unavailable');
  } finally {
    await app.close();
  }
});

it('reports ready only when the configured Sui read succeeds', async () => {
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      checkSui: async () => ({ status: 'ok', network: 'testnet', checkpoint: '42' }),
      storageStatus: () => 'ready',
    },
  );
  try {
    const response = await app.inject('/ready');
    expect(response.statusCode).toBe(200);
    expect(suiReadinessSchema.parse(response.json())).toEqual({
      status: 'ok',
      network: 'testnet',
      checkpoint: '42',
    });
  } finally {
    await app.close();
  }
});

it('keeps liveness up while storage is unconfigured and reports storage readiness separately', async () => {
  const storage = createStorageRuntime(undefined);
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      checkSui: async () => ({ status: 'ok', network: 'testnet', checkpoint: '42' }),
      storageStatus: () => storage.status,
      store: storage.documentStore,
    },
  );
  try {
    expect((await app.inject('/health')).statusCode).toBe(200);
    const ready = await app.inject('/ready');
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toMatchObject({ storage: { status: 'not_configured' } });
    const fullReady = await app.inject('/ready/application');
    expect(fullReady.statusCode).toBe(503);
    expect(fullReady.json()).toMatchObject({ storage: { status: 'not_configured' } });
    const status = await app.inject('/v1/status');
    expect(status.statusCode).toBe(200);
    expect(status.json()).toEqual({ storage: { status: 'not_configured' } });
    const demo = await app.inject('/v1/demo/session');
    const alerts = await app.inject('/v1/alerts');
    expect(demo.statusCode).toBe(503);
    expect(alerts.statusCode).toBe(503);
    expect(demo.json()).toEqual(alerts.json());
    expect(demo.json()).toMatchObject({ error: 'DATABASE_NOT_CONFIGURED' });
  } finally {
    await app.close();
    await storage.close();
  }
});

it('previews expired documents before deleting them when storage is ready', async () => {
  const cleanupExpiredDocuments = vi.fn(async ({ dryRun }: { dryRun?: boolean }) => ({
    dryRun: dryRun ?? false,
    limit: 100,
    total: dryRun ? 1 : 1,
    namespaces: { demo_sessions: 1 },
  }));
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      checkSui: async () => ({ status: 'ok', network: 'testnet', checkpoint: '42' }),
      storageStatus: () => 'ready',
      cleanupExpiredDocuments,
    },
  );
  try {
    await app.ready();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cleanupExpiredDocuments.mock.calls.map(([options]) => options.dryRun)).toEqual([
      true,
      false,
    ]);
  } finally {
    await app.close();
  }
});

it('runs the cleanup pass with an empty TTL preview to prune older registry orphans', async () => {
  const cleanupExpiredDocuments = vi.fn(async ({ dryRun }: { dryRun?: boolean }) => ({
    dryRun: dryRun ?? false,
    limit: 100,
    total: 0,
    namespaces: { demo_sessions: 0 },
  }));
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      checkSui: async () => ({ status: 'ok', network: 'testnet', checkpoint: '42' }),
      storageStatus: () => 'ready',
      cleanupExpiredDocuments,
    },
  );
  try {
    await app.ready();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cleanupExpiredDocuments.mock.calls.map(([options]) => options.dryRun)).toEqual([
      true,
      false,
    ]);
  } finally {
    await app.close();
  }
});

it('does not start cleanup while storage is unavailable', async () => {
  const cleanupExpiredDocuments = vi.fn();
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    { storageStatus: () => 'unavailable', cleanupExpiredDocuments },
  );
  try {
    await app.ready();
    expect(cleanupExpiredDocuments).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it('GET /health returns the public health contract', async () => {
  const app = buildApp();
  try {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ status: 'ok' });
  } finally {
    await app.close();
  }
});

it('GET /v1/networks returns Sui networks and defaults to transaction-enabled Testnet', async () => {
  const app = buildApp();
  try {
    const response = await app.inject({ method: 'GET', url: '/v1/networks' });
    expect(response.statusCode).toBe(200);
    const data = suiNetworksResponseSchema.parse(response.json());
    expect(data.defaultNetwork).toBe('testnet');
    expect(data.networks.map((network) => network.network)).toEqual(['testnet', 'mainnet']);
    expect(data.networks.filter((network) => network.transactionEnabled)).toHaveLength(1);
  } finally {
    await app.close();
  }
});

it('GET /v1/networks preserves release metadata when the configured default changes', async () => {
  const app = buildApp({}, { defaultNetwork: 'mainnet' });
  try {
    const response = await app.inject({ method: 'GET', url: '/v1/networks' });
    const data = suiNetworksResponseSchema.parse(response.json());
    expect(data.defaultNetwork).toBe('mainnet');
    expect(data.networks).toHaveLength(2);
    expect(data.networks.find((network) => network.network === 'mainnet')?.transactionEnabled).toBe(
      false,
    );
  } finally {
    await app.close();
  }
});

it('does not expose the legacy EVM chain catalog', async () => {
  const app = buildApp();
  try {
    const response = await app.inject({ method: 'GET', url: '/v1/chains' });
    expect(response.statusCode).toBe(404);
  } finally {
    await app.close();
  }
});
