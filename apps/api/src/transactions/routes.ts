import { digestStatusSchema } from '@whaledex/shared';
import type { FastifyInstance } from 'fastify';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { z } from 'zod';
import { address } from '../accounts/routes.js';
export type DigestStatus = {
  digest: string;
  owner: string;
  network: 'testnet';
  status: 'confirmed' | 'failed' | 'unknown';
};
export type TransactionReader = (owner: string, digest: string) => Promise<DigestStatus>;
export function createTransactionReader(client: SuiGrpcClient): TransactionReader {
  return async (owner, digest) => {
    if (client.network !== 'testnet') throw new Error('Testnet required');
    const { response } = await client.ledgerService.getServiceInfo({});
    if (response.chain !== 'testnet') throw new Error('Network mismatch');
    const result = await client.core.getTransaction({ digest, include: { transaction: true } });
    const tx = result.Transaction ?? result.FailedTransaction;
    if (
      tx.digest !== digest ||
      !tx.transaction.sender ||
      normalizeSuiAddress(tx.transaction.sender) !== owner
    )
      throw new Error('Transaction owner mismatch');
    return {
      digest,
      owner,
      network: 'testnet',
      status: result.$kind === 'FailedTransaction' ? 'failed' : 'confirmed',
    };
  };
}
export function registerTransactionRoutes(app: FastifyInstance, read: TransactionReader) {
  app.get('/v1/transactions/:digest', async (request, reply) => {
    const params = z
      .object({ digest: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{43,44}$/) })
      .safeParse(request.params);
    const query = z.object({ owner: address }).strict().safeParse(request.query);
    if (!params.success || !query.success)
      return reply.code(400).send({ code: 'INVALID_TRANSACTION' });
    try {
      return reply
        .header('Cache-Control', 'no-store')
        .send(digestStatusSchema.parse(await read(query.data.owner, params.data.digest)));
    } catch {
      return reply.header('Cache-Control', 'no-store').code(503).send({
        digest: params.data.digest,
        owner: query.data.owner,
        network: 'testnet',
        status: 'unknown',
        code: 'TRANSACTION_SOURCE_UNAVAILABLE',
      });
    }
  });
}
