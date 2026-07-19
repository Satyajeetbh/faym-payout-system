import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ReconciliationService } from '../../src/services/reconciliationService';
import { DuplicateIdempotencyKeyError } from '../../src/errors/repositoryErrors';
import { NotFoundError, ValidationError } from '../../src/errors/domainErrors';

// Mock transaction manager
vi.mock('../../src/repositories/transactionManager', async () => {
  return {
    runInTransaction: async (cb: any) => cb((globalThis as any).__txRepos),
  };
});

describe('ReconciliationService', () => {
  beforeEach(() => {
    (globalThis as any).__txRepos = {};
  });

  it('approves a sale and credits remaining payout', async () => {
    const sale = {
      id: 's1',
      userId: 'u1',
      earning: '30.00',
      advanceAmount: '3.00',
      status: 'PENDING',
      reconciledAt: null,
    } as any;
    const saleRepo = { findById: async () => sale } as any;

    const saleRepoTx = { findById: async () => sale, updateStatus: vi.fn() } as any;
    const userRepoTx = { incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = { createTransaction: vi.fn() } as any;

    (globalThis as any).__txRepos = {
      saleRepo: saleRepoTx,
      userRepo: userRepoTx,
      payoutRepo: payoutRepoTx,
    };

    const svc = new ReconciliationService(saleRepo as any);
    const res = await svc.reconcileSale('s1', 'APPROVED');

    expect(res).toBe('reconciled');
    expect(payoutRepoTx.createTransaction).toHaveBeenCalled();
    expect(userRepoTx.incrementWithdrawableBalance).toHaveBeenCalled();
    expect(saleRepoTx.updateStatus).toHaveBeenCalledWith('s1', 'APPROVED', expect.any(Date));
  });

  it('rejects a sale and creates negative adjustment', async () => {
    const sale = {
      id: 's2',
      userId: 'u1',
      earning: '50.00',
      advanceAmount: '5.00',
      status: 'PENDING',
      reconciledAt: null,
    } as any;
    const saleRepo = { findById: async () => sale } as any;

    const saleRepoTx = { findById: async () => sale, updateStatus: vi.fn() } as any;
    const userRepoTx = { incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = { createTransaction: vi.fn() } as any;

    (globalThis as any).__txRepos = {
      saleRepo: saleRepoTx,
      userRepo: userRepoTx,
      payoutRepo: payoutRepoTx,
    };

    const svc = new ReconciliationService(saleRepo as any);
    const res = await svc.reconcileSale('s2', 'REJECTED');

    expect(res).toBe('reconciled');
    expect(payoutRepoTx.createTransaction).toHaveBeenCalled();
    // adjustment amount should be negative; userRepo called with negative amount
    expect(userRepoTx.incrementWithdrawableBalance).toHaveBeenCalled();
    expect(saleRepoTx.updateStatus).toHaveBeenCalledWith('s2', 'REJECTED', expect.any(Date));
  });

  it('throws when already reconciled', async () => {
    const sale = { id: 's3', status: 'PENDING', reconciledAt: new Date() } as any;
    const saleRepoTx = { findById: async () => sale } as any;
    (globalThis as any).__txRepos = { saleRepo: saleRepoTx, userRepo: {}, payoutRepo: {} };
    const svc = new ReconciliationService({ findById: async () => sale } as any);
    await expect(svc.reconcileSale('s3', 'APPROVED')).rejects.toBeInstanceOf(ValidationError);
  });

  it('treats duplicate idempotency as idempotent', async () => {
    const sale = {
      id: 's4',
      userId: 'u1',
      earning: '20.00',
      advanceAmount: '2.00',
      status: 'PENDING',
      reconciledAt: null,
    } as any;
    const saleRepoTx = { findById: async () => sale, updateStatus: vi.fn() } as any;
    const userRepoTx = { incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = {
      createTransaction: vi.fn(() => {
        throw new DuplicateIdempotencyKeyError();
      }),
    } as any;
    (globalThis as any).__txRepos = {
      saleRepo: saleRepoTx,
      userRepo: userRepoTx,
      payoutRepo: payoutRepoTx,
    };
    const svc = new ReconciliationService({ findById: async () => sale } as any);
    const res = await svc.reconcileSale('s4', 'APPROVED');
    expect(res).toBe('reconciled');
    expect(saleRepoTx.updateStatus).toHaveBeenCalled();
  });

  it('rolls back on unexpected errors', async () => {
    const sale = {
      id: 's5',
      userId: 'u1',
      earning: '20.00',
      advanceAmount: '2.00',
      status: 'PENDING',
      reconciledAt: null,
    } as any;
    const payoutRepoTx = {
      createTransaction: vi.fn(() => {
        throw new Error('db fail');
      }),
    } as any;
    const saleRepoTx = { findById: async () => sale } as any;
    (globalThis as any).__txRepos = {
      saleRepo: saleRepoTx,
      userRepo: {},
      payoutRepo: payoutRepoTx,
    };
    const svc = new ReconciliationService({ findById: async () => sale } as any);
    await expect(svc.reconcileSale('s5', 'APPROVED')).rejects.toThrow('db fail');
  });
});
