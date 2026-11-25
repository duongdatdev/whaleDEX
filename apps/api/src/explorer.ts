import { SuiGrpcClient } from '@mysten/sui/grpc';
import type { FastifyInstance } from 'fastify';
import {
  checkpointNumberSchema,
  explorerCheckpointSchema,
  explorerCheckpointsResponseSchema,
} from '@whaledex/shared';

export function createExplorerReader() {
  const client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: 'https://fullnode.testnet.sui.io:443',
    timeout: 4000,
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
      } catch {
        return reply.code(503).send({ error: 'CHECKPOINT_UNAVAILABLE' });
      }
    },
  );
}
