'use client';

import { useCurrentAccount, useDAppKit } from '@mysten/dapp-kit-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { applicationRequest } from '../lib/application-client';
import { LivePortfolio } from './live-portfolio';

const sessionSchema = z.object({ address: z.string(), expiresAt: z.number().int().positive() });
const challengeSchema = z.object({
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  message: z.string().min(1),
});

export function ConnectedPortfolio() {
  const account = useCurrentAccount();
  return account ? <PortfolioSession key={account.address} account={account} /> : <LivePortfolio />;
}

function PortfolioSession({
  account,
}: {
  account: NonNullable<ReturnType<typeof useCurrentAccount>>;
}) {
  const kit = useDAppKit();
  const active = useRef<AbortController | null>(null);
  const [expiresAt, setExpiresAt] = useState<number>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    async function restore() {
      const response = await fetch('/api/application/auth/session', {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) return;
      const session = sessionSchema.parse(await response.json());
      if (!controller.signal.aborted && session.address === account.address) {
        setExpiresAt(session.expiresAt);
      }
    }
    void restore().catch(() => {});
    return () => controller.abort();
  }, [account.address]);

  useEffect(() => {
    if (expiresAt === undefined) return;
    const timer = window.setTimeout(
      () => setExpiresAt(undefined),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  async function changeConsent() {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || working) return;
    setWorking(true);
    setError('');
    try {
      if (expiresAt !== undefined) {
        const response = await applicationRequest('auth/logout', { method: 'POST', signal });
        if (!response.ok) throw new Error('Logout failed');
        if (!signal.aborted) setExpiresAt(undefined);
        return;
      }
      const post = (path: string, body: unknown) =>
        applicationRequest(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });
      const issued = await post('auth/challenge', { address: account.address });
      if (!issued.ok) throw new Error('Challenge failed');
      const challenge = challengeSchema.parse(await issued.json());
      if (signal.aborted) return;
      const { signature } = await kit.signPersonalMessage({
        account,
        message: new TextEncoder().encode(challenge.message),
      });
      if (signal.aborted) return;
      const verified = await post('auth/verify', { nonce: challenge.nonce, signature });
      if (!verified.ok) throw new Error('Verification failed');
      const session = sessionSchema.parse(await verified.json());
      if (session.address !== account.address) throw new Error('Wallet mismatch');
      if (!signal.aborted) setExpiresAt(session.expiresAt);
    } catch {
      if (!signal.aborted) {
        setError(
          expiresAt === undefined
            ? 'Không xác minh được ví. Hãy thử lại.'
            : 'Không tắt được lịch sử. Hãy thử lại.',
        );
      }
    } finally {
      if (!signal.aborted) setWorking(false);
    }
  }

  return (
    <section aria-label="Danh mục ví">
      <LivePortfolio owner={account.address} historyEnabled={expiresAt !== undefined} />
      <button
        type="button"
        className="btn btn-secondary"
        disabled={working}
        onClick={() => void changeConsent()}
      >
        {expiresAt === undefined ? 'Xác minh ví để xem lịch sử' : 'Tắt lịch sử ví'}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
