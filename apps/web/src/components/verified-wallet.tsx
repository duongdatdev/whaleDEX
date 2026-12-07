'use client';

import { useCurrentAccount, useCurrentNetwork } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { applicationRequest } from '../lib/application-client';
import { dAppKit } from '../lib/dapp-kit';

const sessionSchema = z.object({ address: z.string(), expiresAt: z.number().int().positive() });
const challengeSchema = z.object({ nonce: z.string(), message: z.string() });

export function VerifiedWallet({ children }: { children: (address: string) => ReactNode }) {
  const account = useCurrentAccount({ dAppKit });
  const network = useCurrentNetwork({ dAppKit });
  if (!account || network !== 'testnet' || !account.chains.includes('sui:testnet'))
    return <p>Kết nối ví Sui Testnet để tiếp tục.</p>;
  return (
    <WalletSession key={account.address} account={account}>
      {children(account.address)}
    </WalletSession>
  );
}

function WalletSession({
  account,
  children,
}: {
  account: NonNullable<ReturnType<typeof useCurrentAccount>>;
  children: ReactNode;
}) {
  const active = useRef<AbortController | null>(null);
  const [expiresAt, setExpiresAt] = useState(0);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void fetch('/api/application/auth/session', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const session = sessionSchema.parse(await response.json());
        if (!controller.signal.aborted && session.address === account.address)
          setExpiresAt(session.expiresAt);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [account.address]);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(() => setExpiresAt(0), Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  async function verify() {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || pending) return;
    setPending(true);
    setError('');
    async function post(path: string, body: unknown) {
      const response = await applicationRequest(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
      if (!response.ok) throw new Error('Wallet verification failed');
      return response.json();
    }
    try {
      const challenge = challengeSchema.parse(
        await post('auth/challenge', { address: account.address }),
      );
      if (signal?.aborted) return;
      const { signature } = await dAppKit.signPersonalMessage({
        account,
        message: new TextEncoder().encode(challenge.message),
      });
      if (signal?.aborted) return;
      const session = sessionSchema.parse(
        await post('auth/verify', { nonce: challenge.nonce, signature }),
      );
      if (session.address !== account.address) throw new Error('Wallet mismatch');
      if (!signal?.aborted) setExpiresAt(session.expiresAt);
    } catch {
      if (!signal?.aborted) setError('Không xác minh được ví. Hãy thử lại.');
    } finally {
      if (!signal?.aborted) setPending(false);
    }
  }

  if (expiresAt) return children;
  return (
    <section>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={pending}
        onClick={() => void verify()}
      >
        {pending ? 'Đang kiểm tra phiên ví…' : 'Ký để xác minh ví'}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
