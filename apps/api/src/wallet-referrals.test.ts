import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';

it('binds referral creation and redemption to verified wallets and records no token rewards', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store, now: () => 1_800_000_000_000 });
  const alice = '0x' + 'a'.repeat(64);
  const bob = '0x' + 'b'.repeat(64);
  const aliceToken = 'a'.repeat(64);
  const bobToken = 'b'.repeat(64);
  await store.update(
    'wallet_sessions',
    aliceToken,
    { address: alice, expiresAt: 2_000_000_000_000, revoked: false },
    () => undefined,
  );
  await store.update(
    'wallet_sessions',
    bobToken,
    { address: bob, expiresAt: 2_000_000_000_000, revoked: false },
    () => undefined,
  );
  const headers = (token: string) => ({
    cookie: `whaledex_wallet=${token}`,
    origin: 'http://localhost:3000',
  });
  try {
    expect((await app.inject(`/v1/wallet/referrals?address=${alice}`)).statusCode).toBe(401);
    const create = await app.inject({
      method: 'POST',
      url: `/v1/wallet/referrals/create?address=${alice}`,
      headers: headers(aliceToken),
      payload: {},
    });
    expect(create.statusCode).toBe(200);
    const code = create.json().inviteCode as string;
    expect(code).toMatch(/^[A-Z0-9]{10}$/);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/wallet/referrals/redeem?address=${alice}`,
          headers: headers(aliceToken),
          payload: { code },
        })
      ).statusCode,
    ).toBe(409);
    const redeemed = await app.inject({
      method: 'POST',
      url: `/v1/wallet/referrals/redeem?address=${bob}`,
      headers: headers(bobToken),
      payload: { code },
    });
    expect(redeemed.json()).toMatchObject({ mode: 'wallet', referredBy: code, canRedeem: false });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/wallet/referrals/create?address=${bob}`,
          headers: headers(bobToken),
          payload: {},
        })
      ).statusCode,
    ).toBe(200);
    const aliceState = await app.inject({
      url: `/v1/wallet/referrals?address=${alice}`,
      headers: headers(aliceToken),
    });
    expect(aliceState.json()).toEqual({
      mode: 'wallet',
      inviteCode: code,
      referredBy: null,
      referralCount: 1,
      canRedeem: true,
    });
    expect(await store.get('wallet_referrals', 'registry')).toMatchObject({
      codes: { [code]: { owner: alice } },
      invitees: { [bob]: { code } },
    });
  } finally {
    await app.close();
  }
});
