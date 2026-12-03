import { SuiGrpcClient, RpcError } from '@mysten/sui/grpc';
import type { FastifyInstance } from 'fastify';
import {
  checkpointNumberSchema,
  explorerCheckpointSchema,
  explorerCheckpointsResponseSchema,
  explorerAddressSchema,
  explorerTransactionSchema,
  explorerWalletSchema,
  transactionDigestSchema,
  resolveSuiConnection,
} from '@whaledex/shared';

export function createExplorerReader(input: { grpcUrl?: string; timeoutMs?: number } = {}) {
  const config = resolveSuiConnection({ network: 'testnet', ...input });
  const client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: config.grpcUrl,
    timeout: Math.min(config.timeoutMs, 4000),
  });
  async function tip() {
    const { response } = await client.ledgerService.getServiceInfo({});
    if (response.chain !== 'testnet' || response.checkpointHeight === undefined)
      throw new Error('WRONG_NETWORK');
    return response.checkpointHeight;
  }
  async function checkpoint(sequence: string) {
    const { response } = await client.ledgerService.getCheckpoint({
      checkpointId: { oneofKind: 'sequenceNumber', sequenceNumber: BigInt(sequence) },
      readMask: {
        paths: [
          'sequence_number',
          'digest',
          'summary.timestamp',
          'contents.transactions.transaction',
        ],
      },
    });
    const value = response.checkpoint;
    const timestamp = value?.summary?.timestamp;
    const transactions = value?.contents?.transactions ?? [];
    return explorerCheckpointSchema.parse({
      sequence: value?.sequenceNumber?.toString(),
      digest: value?.digest,
      time: timestamp ? Number(timestamp.seconds) * 1000 + Math.floor(timestamp.nanos / 1e6) : null,
      transactions: transactions.slice(0, 50).map((tx) => tx.transaction),
      truncated: transactions.length > 50,
    });
  }
  return {
    transaction: async (digest: string) => {
      await tip();
      const { response } = await client.ledgerService.getTransaction({
        digest,
        readMask: {
          paths: [
            'digest',
            'checkpoint',
            'timestamp',
            'transaction.sender',
            'effects.status.success',
          ],
        },
      });
      const value = response.transaction;
      return explorerTransactionSchema.parse({
        digest: value?.digest,
        checkpoint: value?.checkpoint?.toString() ?? null,
        sender: value?.transaction?.sender ?? null,
        time: value?.timestamp
          ? Number(value.timestamp.seconds) * 1000 + Math.floor(value.timestamp.nanos / 1e6)
          : null,
        status:
          value?.effects?.status?.success === true
            ? 'success'
            : value?.effects?.status?.success === false
              ? 'failure'
              : 'unknown',
      });
    },
    wallet: async (address: string) => {
      await tip();
      const value = await client.listBalances({ owner: address, limit: 20 });
      return explorerWalletSchema.parse({
        address,
        scope: 'wallet-balances-only',
        balances: value.balances.map(({ coinType, balance }) => ({ coinType, balance })),
        hasMore: value.hasNextPage,
      });
    },
    checkpoints: async () => {
      const height = await tip();
      return Promise.all(
        Array.from({ length: Number(height < 4n ? height + 1n : 5n) }, (_, i) =>
          checkpoint(String(height - BigInt(i))),
        ),
      );
    },
    checkpoint: async (sequence: string) => {
      await tip();
      return checkpoint(sequence);
    },
  };
}
export function registerExplorerRoutes(app: FastifyInstance, reader = createExplorerReader()) {
  for (const kind of ['transaction', 'wallet'] as const) {
    app.get<{ Params: { value: string } }>(
      `/v1/explorer/${kind}/:value`,
      async (request, reply) => {
        reply.header('Cache-Control', 'no-store');
        const value = (
          kind === 'transaction' ? transactionDigestSchema : explorerAddressSchema
        ).safeParse(request.params.value);
        if (!value.success) return reply.code(400).send({ error: 'INVALID_EXPLORER_QUERY' });
        try {
          return { network: 'testnet', [kind]: await reader[kind](value.data) };
        } catch (error) {
          if (error instanceof RpcError && error.code === 'NOT_FOUND')
            return reply.code(404).send({ error: 'EXPLORER_NOT_FOUND' });
          return reply.code(503).send({ error: 'EXPLORER_LOOKUP_UNAVAILABLE' });
        }
      },
    );
  }
  app.get('/v1/explorer/checkpoints', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      return explorerCheckpointsResponseSchema.parse({
        network: 'testnet',
        scope: 'recent-checkpoints',
        checkpoints: await reader.checkpoints(),
      });
    } catch {
      return reply.code(503).send({ error: 'EXPLORER_UNAVAILABLE' });
    }
  });
  app.get<{ Params: { sequence: string } }>(
    '/v1/explorer/checkpoints/:sequence',
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const sequence = checkpointNumberSchema.safeParse(request.params.sequence);
      if (!sequence.success) return reply.code(400).send({ error: 'INVALID_CHECKPOINT' });
      try {
        return {
          network: 'testnet',
          scope: 'single-checkpoint',
          checkpoint: await reader.checkpoint(sequence.data),
        };
      } catch (error) {
        if (error instanceof RpcError && error.code === 'NOT_FOUND')
          return reply.code(404).send({ error: 'CHECKPOINT_NOT_FOUND' });
        return reply.code(503).send({ error: 'CHECKPOINT_UNAVAILABLE' });
      }
    },
  );
}
