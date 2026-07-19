import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WithdrawalService } from '../../src/services/withdrawalService';
import { NotFoundError, ValidationError } from '../../src/errors/domainErrors';
import { DuplicateIdempotencyKeyError } from '../../src/errors/repositoryErrors';

vi.mock('../../src/repositories/transactionManager', async () => {
  return {
    runInTransaction: async (cb: any) => cb((globalThis as any).__txRepos),
  };
});

describe('WithdrawalService', () => {
  beforeEach(() => {
    (globalThis as any).__txRepos = {};
  });

  it('creates a withdrawal successfully', async () => {
    const user = { id: 'u1', withdrawableBalance: '100.00', lastWithdrawalAt: null } as any;
    const userRepoTx = {
      findById: async () => user,
      incrementWithdrawableBalance: vi.fn(),
      updateLastWithdrawalAt: vi.fn(),
    } as any;
    const withdrawalRepoTx = {
      create: vi.fn((d: any) => ({ id: 'w1', ...d })),
      findById: async (id: string) => ({ id, userId: 'u1', amount: '50.00', status: 'PENDING' }),
    } as any;
    const payoutRepoTx = { createTransaction: vi.fn() } as any;
    (globalThis as any).__txRepos = {
      userRepo: userRepoTx,
      withdrawalRepo: withdrawalRepoTx,
      payoutRepo: payoutRepoTx,
    };

    const svc = new WithdrawalService(withdrawalRepoTx as any);
    const res = await svc.requestWithdrawal('u1', '50.00');

    expect(res).toHaveProperty('id');
    expect(payoutRepoTx.createTransaction).toHaveBeenCalled();
    expect(userRepoTx.incrementWithdrawableBalance).toHaveBeenCalled();
    expect(userRepoTx.updateLastWithdrawalAt).toHaveBeenCalled();
  });

  it('rejects request when insufficient balance', async () => {
    const user = { id: 'u2', withdrawableBalance: '10.00', lastWithdrawalAt: null } as any;
    const userRepoTx = { findById: async () => user } as any;
    (globalThis as any).__txRepos = { userRepo: userRepoTx, withdrawalRepo: {}, payoutRepo: {} };
    const svc = new WithdrawalService({ create: async () => ({}) } as any);
    await expect(svc.requestWithdrawal('u2', '50.00')).rejects.toBeInstanceOf(ValidationError);
  });

  it('enforces 24-hour restriction', async () => {
    const now = new Date();
    const last = new Date(now.getTime() - 2 * 60 * 60 * 1000); // 2 hours ago
    const user = { id: 'u3', withdrawableBalance: '100.00', lastWithdrawalAt: last } as any;
    const userRepoTx = { findById: async () => user } as any;
    (globalThis as any).__txRepos = { userRepo: userRepoTx, withdrawalRepo: {}, payoutRepo: {} };
    const svc = new WithdrawalService({ create: async () => ({}) } as any);
    await expect(svc.requestWithdrawal('u3', '10.00')).rejects.toBeInstanceOf(ValidationError);
  });

  it('recovers a failed withdrawal', async () => {
    const withdrawal = { id: 'w2', userId: 'u4', amount: '20.00', status: 'PENDING' } as any;
    const withdrawalRepoTx = {
      findById: async () => withdrawal,
      updateStatus: vi.fn(),
      findById: async () => withdrawal,
    } as any;
    const userRepoTx = { incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = {
      findByIdempotencyKey: async () => null,
      createTransaction: vi.fn(),
    } as any;
    (globalThis as any).__txRepos = {
      withdrawalRepo: withdrawalRepoTx,
      userRepo: userRepoTx,
      payoutRepo: payoutRepoTx,
    };

    const svc = new WithdrawalService({ create: async () => ({}) } as any);
    const res = await svc.recoverWithdrawal('w2', 'FAILED', 'network');
    expect(payoutRepoTx.createTransaction).toHaveBeenCalled();
    expect(userRepoTx.incrementWithdrawableBalance).toHaveBeenCalled();
    expect(withdrawalRepoTx.updateStatus).toHaveBeenCalled();
  });

  it('treats duplicate reversal as idempotent', async () => {
    const withdrawal = { id: 'w3', userId: 'u5', amount: '30.00', status: 'PENDING' } as any;
    const withdrawalRepoTx = {
      findById: async () => withdrawal,
      updateStatus: vi.fn(),
      findById: async () => withdrawal,
    } as any;
    const userRepoTx = { incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = {
      findByIdempotencyKey: async () => ({ id: 'pt1' }),
      createTransaction: vi.fn(),
    } as any;
    (globalThis as any).__txRepos = {
      withdrawalRepo: withdrawalRepoTx,
      userRepo: userRepoTx,
      payoutRepo: payoutRepoTx,
    };

    const svc = new WithdrawalService({ create: async () => ({}) } as any);
    const res = await svc.recoverWithdrawal('w3', 'FAILED', 'network');
    expect(payoutRepoTx.createTransaction).not.toHaveBeenCalled();
    expect(withdrawalRepoTx.updateStatus).toHaveBeenCalled();
  });

  it('handles DuplicateIdempotencyKeyError during recovery as idempotent', async () => {
    const withdrawal = { id: 'w4', userId: 'u6', amount: '40.00', status: 'PENDING' } as any;
    const withdrawalRepoTx = {
      findById: async () => withdrawal,
      updateStatus: vi.fn(),
      findById: async () => withdrawal,
    } as any;
    const userRepoTx = { incrementWithdrawableBalance: vi.fn() } as any;
    const payoutRepoTx = {
      findByIdempotencyKey: async () => null,
      createTransaction: vi.fn(() => {
        throw new DuplicateIdempotencyKeyError();
      }),
    } as any;
    (globalThis as any).__txRepos = {
      withdrawalRepo: withdrawalRepoTx,
      userRepo: userRepoTx,
      payoutRepo: payoutRepoTx,
    };

    const svc = new WithdrawalService({ create: async () => ({}) } as any);
    const res = await svc.recoverWithdrawal('w4', 'FAILED', 'network');
    expect(withdrawalRepoTx.updateStatus).toHaveBeenCalled();
  });
});
