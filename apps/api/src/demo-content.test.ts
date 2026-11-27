import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { registerDemoContentRoutes } from './demo-content.js';
it('keeps categorized announcement seeds explicitly isolated as demo content', async () => {
  const app = Fastify();
  registerDemoContentRoutes(app);
  try {
    const response = await app.inject(
      '/v1/demo/announcements?category=' + encodeURIComponent('Cập nhật'),
    );
    expect(response.json()).toMatchObject({
      mode: 'demo',
      source: 'seeded',
      items: [{ id: 'demo-update', kind: 'Cập nhật' }],
    });
    expect((await app.inject('/v1/demo/announcements?category=live')).statusCode).toBe(400);
  } finally {
    await app.close();
  }
});
