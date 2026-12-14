import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker.mjs';

test('forwards the original path, origin and body with trusted proxy headers', async () => {
  const request = new Request('https://example.org/api/application/demo/session?q=1', {
    method: 'POST',
    headers: {
      Origin: 'https://example.org',
      'CF-Connecting-IP': '192.0.2.1',
      'X-Forwarded-For': 'forged',
      'X-Forwarded-Host': 'forged',
    },
    body: '{}',
  });
  let received;
  const response = await worker.fetch(request, {
    WEB: {
      async fetch(upstream, options) {
        received = { upstream, options };
        return Response.redirect('https://example.org/trade', 307);
      },
    },
  });
  assert.equal(response.status, 307);
  const { upstream, options } = received;
  assert.equal(options.redirect, 'manual');
  assert.equal(upstream.url, 'http://example.org/api/application/demo/session?q=1');
  assert.equal(upstream.headers.get('origin'), 'https://example.org');
  assert.equal(upstream.headers.get('x-forwarded-host'), 'example.org');
  assert.equal(upstream.headers.get('x-forwarded-for'), '192.0.2.1');
  assert.equal(upstream.headers.get('x-real-ip'), '192.0.2.1');
  assert.equal(await upstream.text(), '{}');
});

test('redirects HTTP and hides connector errors', async () => {
  const redirect = await worker.fetch(new Request('http://example.org/swap'));
  assert.equal(redirect.headers.get('Location'), 'https://example.org/swap');
  const failure = await worker.fetch(new Request('https://example.org/'), {
    WEB: {
      fetch() {
        throw new Error('private');
      },
    },
  });
  assert.equal(failure.status, 503);
  assert.equal(failure.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await failure.text(), /private/);
});
