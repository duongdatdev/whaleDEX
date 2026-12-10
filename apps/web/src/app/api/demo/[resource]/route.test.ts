import { afterEach, expect, it, vi } from 'vitest';
import { GET } from './route';
afterEach(() => vi.unstubAllEnvs());
it('reports invalid server origins as an unavailable demo source', async () => {
  vi.stubEnv('API_ORIGIN', 'not-a-url');
  const result = await GET(new Request('http://localhost/api/demo/announcements'), {
    params: Promise.resolve({ resource: 'announcements' }),
  });
  expect(result.status).toBe(503);
  expect(await result.json()).toEqual({ error: 'DEMO_FEED_UNAVAILABLE' });
});
