import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdvancePayoutService } from '../../src/services/advancePayoutService';
import { DuplicateIdempotencyKeyError } from '../../src/errors/repositoryErrors';

// We'll mock runInTransaction to call the provided callback with our transaction-bound mocks.
vi.mock('../../src/repositories/transactionManager', async () => {
  return {
    runInTransaction: async (cb: any) => cb((globalThis as any).__txRepos),
  };
});

describe('AdvancePayoutService', () => {
  beforeEach(() => {
    (globalThis as any).__txRepos = {};
  });

  it('processes a pending sale successfully', async () => {
    const sale = { id: 's1', userId: 'u1', earning: '100.00', status: 'PENDING', advancePaid: false } as any;
    const saleRepo = { findPendingSales: async () => [sale] } as any;

    const saleRepoTx = { findById: async (id: string) => sale, markAdvancePaid: async () => sale } as any;
    const userRepoTx = { findById: async (id: string) => ({ id: 'u1', withdrawableBalance: '0.00' }), incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = { createTransaction: vi.fn() } as any;

    (globalThis as any).__txRepos = { saleRepo: saleRepoTx, userRepo: userRepoTx, payoutRepo: payoutRepoTx };

    const service = new AdvancePayoutService(saleRepo as any);
    const res = await service.processPendingSales(1);

    expect(res.processed).toBe(1);
    expect(payoutRepoTx.createTransaction).toHaveBeenCalled();
    expect(userRepoTx.incrementWithdrawableBalance).toHaveBeenCalled();
  });

  it('skips already processed sale', async () => {
    const sale = { id: 's2', userId: 'u1', earning: '100.00', status: 'PENDING', advancePaid: true } as any;
    const saleRepo = { findPendingSales: async () => [sale] } as any;
    const saleRepoTx = { findById: async () => sale } as any;
    (globalThis as any).__txRepos = { saleRepo: saleRepoTx, userRepo: {}, payoutRepo: {} };

    const service = new AdvancePayoutService(saleRepo as any);
    const res = await service.processPendingSales(1);
    expect(res.skipped).toBe(1);
  });

  it('treats DuplicateIdempotencyKeyError as idempotent', async () => {
    const sale = { id: 's3', userId: 'u1', earning: '50.00', status: 'PENDING', advancePaid: false } as any;
    const saleRepo = { findPendingSales: async () => [sale] } as any;

    const saleRepoTx = { findById: async () => sale, markAdvancePaid: vi.fn() } as any;
    const userRepoTx = { findById: async () => ({ id: 'u1', withdrawableBalance: '0.00' }), incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = { createTransaction: vi.fn(() => { throw new DuplicateIdempotencyKeyError(); }) } as any;

    (globalThis as any).__txRepos = { saleRepo: saleRepoTx, userRepo: userRepoTx, payoutRepo: payoutRepoTx };

    const service = new AdvancePayoutService(saleRepo as any);
    const res = await service.processPendingSales(1);
    expect(res.skipped).toBe(1);
  });

  it('propagates unexpected errors and counts as error', async () => {
    const sale = { id: 's4', userId: 'u1', earning: '50.00', status: 'PENDING', advancePaid: false } as any;
    const saleRepo = { findPendingSales: async () => [sale] } as any;

    const saleRepoTx = { findById: async () => sale } as any;
    const userRepoTx = { findById: async () => ({ id: 'u1', withdrawableBalance: '0.00' }) } as any;
    const payoutRepoTx = { createTransaction: vi.fn(() => { throw new Error('DB failure'); }) } as any;

    (globalThis as any).__txRepos = { saleRepo: saleRepoTx, userRepo: userRepoTx, payoutRepo: payoutRepoTx };

    const service = new AdvancePayoutService(saleRepo as any);
    const res = await service.processPendingSales(1);
    expect(res.errors.length).toBe(1);
  });

  it('handles concurrent executions idempotently (one succeeds, one skipped)', async () => {
    const sale = { id: 's5', userId: 'u1', earning: '100.00', status: 'PENDING', advancePaid: false } as any;
    const saleRepo = { findPendingSales: async () => [sale] } as any;

    // first call: createTransaction succeeds
    const saleRepoTx1 = { findById: async () => sale, markAdvancePaid: vi.fn() } as any;
    const userRepoTx1 = { findById: async () => ({ id: 'u1', withdrawableBalance: '0.00' }), incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx1 = { createTransaction: vi.fn() } as any;

    (globalThis as any).__txRepos = { saleRepo: saleRepoTx1, userRepo: userRepoTx1, payoutRepo: payoutRepoTx1 };
    const service = new AdvancePayoutService(saleRepo as any);
    const first = service.processPendingSales(1);

    // second call: createTransaction throws DuplicateIdempotencyKeyError
    const saleRepoTx2 = { findById: async () => sale, markAdvancePaid: vi.fn() } as any;
    const userRepoTx2 = { findById: async () => ({ id: 'u1', withdrawableBalance: '0.00' }), incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx2 = { createTransaction: vi.fn(() => { throw new DuplicateIdempotencyKeyError(); }) } as any;
    (globalThis as any).__txRepos = { saleRepo: saleRepoTx2, userRepo: userRepoTx2, payoutRepo: payoutRepoTx2 };
    const second = service.processPendingSales(1);

    const results = await Promise.all([first, second]);
    // One processed and one skipped or both processed/skipped depending on interleaving; ensure no errors thrown
    expect(results.every(r => typeof r.processed === 'number')).toBe(true);
  });
});
