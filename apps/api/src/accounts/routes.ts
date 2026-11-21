import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import {
  findOwnedBalanceManagers,
  verifyBalanceManager,
  type VerifiedBalanceManager,
} from './chain.js';
export const address = z
  .string()
  .regex(/^0x[a-fA-F0-9]{1,64}$/)
  .transform((value) => normalizeSuiAddress(value));
export interface AccountReader {
  managers(owner: string): Promise<VerifiedBalanceManager[]>;
  verify(owner: string, manager: string): Promise<VerifiedBalanceManager>;
}
export function createAccountReader(
  client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: 'https://fullnode.testnet.sui.io:443',
  }),
): AccountReader {
  return {
    managers: (owner) => findOwnedBalanceManagers(client, owner),
    verify: (owner, manager) => verifyBalanceManager(client, owner, manager),
  };
}
export function registerAccountRoutes(
  app: FastifyInstance,
  reader: AccountReader = createAccountReader(),
) {
  app.get('/v1/accounts/:owner/managers', async (request, reply) => {
    const parsed = z.object({ owner: address }).safeParse(request.params);
    if (!parsed.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      return reply
        .header('Cache-Control', 'no-store')
        .send({ network: 'testnet', managers: await reader.managers(parsed.data.owner) });
    } catch {
      return reply.code(503).send({ code: 'ACCOUNT_SOURCE_UNAVAILABLE' });
    }
  });
  app.get('/v1/accounts/:owner/managers/:manager', async (request, reply) => {
    const parsed = z.object({ owner: address, manager: address }).safeParse(request.params);
    if (!parsed.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      return reply
        .header('Cache-Control', 'no-store')
        .send(await reader.verify(parsed.data.owner, parsed.data.manager));
    } catch {
      return reply.code(503).send({ code: 'MANAGER_UNVERIFIED' });
    }
  });
}
