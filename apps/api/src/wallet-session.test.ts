import { expect, it } from 'vitest';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';

it('verifies actual personal signatures and consumes the nonce once', async () => {
  let time = 100000;
  const app = buildApp({}, undefined, { store: createTestStore(), now: () => time });
  const key = Ed25519Keypair.generate();
  const address = key.toSuiAddress();
  const headers = { origin: 'http://localhost:3000' };
  const response = await app.inject({
    method: 'POST',
    url: '/v1/auth/challenge',
    headers,
    payload: { address },
  });
  const cookie = String(response.headers['set-cookie']).split(';')[0];
  const challenge = response.json();
  const { signature } = await key.signPersonalMessage(new TextEncoder().encode(challenge.message));
  const request = {
    method: 'POST' as const,
    url: '/v1/auth/verify',
    headers: { ...headers, cookie },
    payload: { nonce: challenge.nonce, signature },
  };
  const verified = await app.inject(request);
  expect(verified.statusCode).toBe(200);
  const walletCookie = String(verified.headers['set-cookie']).split(';')[0];
  expect((await app.inject(request)).statusCode).toBe(401);
  expect(
    (await app.inject({ url: '/v1/auth/session', headers: { cookie: walletCookie } })).json()
      .address,
  ).toBe(address);
  time += 3600001;
  expect(
    (await app.inject({ url: '/v1/auth/session', headers: { cookie: walletCookie } })).statusCode,
  ).toBe(401);
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/v1/auth/challenge',
        headers: { origin: 'https://evil.test' },
        payload: { address },
      })
    ).statusCode,
  ).toBe(403);
  await app.close();
});
