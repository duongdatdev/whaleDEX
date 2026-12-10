import {
  initialEarnPosition,
  type EarnPosition,
  type EarnAction,
  type EarnAsset,
} from '@whaledex/shared';
import type { FastifyRequest, FastifyReply } from 'fastify';
export interface DocumentStore {
  get<T>(namespace: string, id: string): Promise<T | null>;
  update<T, R>(namespace: string, id: string, initial: T, mutate: (state: T) => R): Promise<R>;
}
export interface DemoDependencies {
  store: DocumentStore;
  sessions: {
    resolveDemoSession(request: FastifyRequest, reply: FastifyReply): Promise<string>;
    requireSameOrigin(request: FastifyRequest): void;
  };
}
export type Subaccount = { id: string; name: string; balance: number };
export type StakingState = {
  wallet: number;
  stakes: number[];
  entries: Array<{ id: string; name: string; action: string; amount: number; time: number }>;
};
export type EarnState = {
  position: EarnPosition;
  entries: Array<{
    id: string;
    action: EarnAction;
    asset: EarnAsset;
    amount: number;
    time: string;
  }>;
};
export type DemoState = {
  earn?: EarnState;
  staking?: StakingState;
  accounts: Subaccount[];
  requests: Record<string, { fingerprint: string; result: unknown }>;
};
export function initialState(): DemoState {
  return {
    accounts: [
      { id: 'TK-01', name: 'Chính', balance: 100000 },
      { id: 'TK-02', name: 'Chiến lược A', balance: 25000 },
    ],
    requests: {},
  };
}
export class DemoError extends Error {
  constructor(
    public code: string,
    public status = 409,
  ) {
    super(code);
  }
}
export function requireDependencies(deps?: DemoDependencies): DemoDependencies {
  if (!deps) throw new DemoError('DEMO_STORAGE_UNAVAILABLE', 503);
  return deps;
}
export async function readDemo(deps: DemoDependencies, session: string) {
  const state = (await deps.store.get<DemoState>('account-demo', session)) ?? initialState();
  return { mode: 'demo' as const, unit: 'hundredths' as const, accounts: state.accounts };
}

export function once<T>(state: DemoState, key: string, payload: unknown, operation: () => T): T {
  const fingerprint = JSON.stringify(payload);
  const existing = state.requests[key];
  if (existing) {
    if (existing.fingerprint !== fingerprint) throw new DemoError('IDEMPOTENCY_CONFLICT');
    return existing.result as T;
  }
  if (Object.keys(state.requests).length >= 1000) throw new DemoError('SESSION_OPERATION_LIMIT');
  const result = operation();
  state.requests[key] = { fingerprint, result };
  return result;
}

export function stakingState(state: DemoState): StakingState {
  return (state.staking ??= { wallet: 10000, stakes: [1200, 0], entries: [] });
}

export function earnState(state: DemoState): EarnState {
  return (state.earn ??= { position: structuredClone(initialEarnPosition), entries: [] });
}
