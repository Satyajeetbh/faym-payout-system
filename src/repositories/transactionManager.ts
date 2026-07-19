import prisma from '../prisma/client';
import { PrismaClient, Prisma } from '@prisma/client';
import { SaleRepository } from './saleRepository';
import { UserRepository } from './userRepository';
import { PayoutTransactionRepository } from './payoutTransactionRepository';
import { WithdrawalRepository } from './withdrawalRepository';

// Helper to run a function inside a Prisma transaction and provide transaction-bound repositories.
export async function runInTransaction<T>(
  callback: (repos: {
    saleRepo: SaleRepository;
    userRepo: UserRepository;
    payoutRepo: PayoutTransactionRepository;
    withdrawalRepo: WithdrawalRepository;
  }) => Promise<T>,
  options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      const saleRepo = new SaleRepository(tx);
      const userRepo = new UserRepository(tx);
      const payoutRepo = new PayoutTransactionRepository(tx);
      const withdrawalRepo = new WithdrawalRepository(tx);
      return callback({ saleRepo, userRepo, payoutRepo, withdrawalRepo });
    },
    { isolationLevel: options?.isolationLevel },
  );
}
