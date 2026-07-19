import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { WithdrawalRepository } from '../repositories/withdrawalRepository';
import { UserRepository } from '../repositories/userRepository';
import { PayoutTransactionRepository } from '../repositories/payoutTransactionRepository';
import { runInTransaction } from '../repositories/transactionManager';
import { DuplicateIdempotencyKeyError } from '../errors/repositoryErrors';
import { NotFoundError, ValidationError } from '../errors/domainErrors';

export class WithdrawalService {
  private withdrawalRepo: WithdrawalRepository;

  constructor(withdrawalRepo?: WithdrawalRepository) {
    this.withdrawalRepo = withdrawalRepo ?? new WithdrawalRepository();
  }

  // Request a withdrawal. This creates a Withdrawal (PENDING), a WITHDRAWAL ledger entry,
  // atomically decrements the user's withdrawableBalance, and updates lastWithdrawalAt.
  // The whole operation runs inside a Serializable transaction for safety.
  async requestWithdrawal(userId: string, amountInput: string | number | Decimal): Promise<any> {
    const amountDecimal = new Decimal(amountInput as any);
    if (!amountDecimal.gt(0)) throw new ValidationError('Amount must be greater than 0');

    return runInTransaction(async ({ userRepo, withdrawalRepo, payoutRepo }) => {
      // Verify user exists
      const user = await userRepo.findById(userId);
      if (!user) throw new NotFoundError(`User not found: ${userId}`);

      const now = new Date();

      // Enforce one withdrawal every 24 hours using lastWithdrawalAt
      if (user.lastWithdrawalAt) {
        const last = new Date(user.lastWithdrawalAt);
        const diffMs = now.getTime() - last.getTime();
        const hours24 = 24 * 60 * 60 * 1000;
        if (diffMs < hours24) throw new ValidationError('Only one withdrawal allowed every 24 hours');
      }

      // Verify sufficient balance
      const balance = new Decimal(user.withdrawableBalance.toString());
      if (balance.lt(amountDecimal)) throw new ValidationError('Insufficient balance');

      // Create Withdrawal record (PENDING)
      const withdrawal = await withdrawalRepo.create({ userId, amount: amountDecimal.toFixed(2), requestedAt: now });

      // Ledger entry: WITHDRAWAL (amount is negative to debit user)
      const amountNegative = amountDecimal.negated().toFixed(2);
      const idempotencyKey = `withdrawal:${withdrawal.id}`;

      try {
        await payoutRepo.createTransaction({
          userId,
          withdrawalId: withdrawal.id,
          type: 'WITHDRAWAL',
          amount: amountNegative,
          status: 'PENDING',
          idempotencyKey,
        });
      } catch (err) {
        if (err instanceof DuplicateIdempotencyKeyError) {
          // Duplicate request — treat as idempotent: return existing withdrawal
          const existing = await withdrawalRepo.findById(withdrawal.id);
          return existing;
        }
        throw err;
      }

      // Atomically decrement the user's withdrawableBalance
      await userRepo.incrementWithdrawableBalance(userId, amountNegative);

      // Update user's lastWithdrawalAt
      await userRepo.updateLastWithdrawalAt(userId, now);

      // Return the created withdrawal (still PENDING)
      return withdrawal;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  // Recover a withdrawal that ended up FAILED/CANCELLED/REJECTED.
  // This creates a WITHDRAWAL_REVERSAL ledger entry, atomically restores balance, and updates withdrawal status.
  async recoverWithdrawal(withdrawalId: string, newStatus: 'FAILED' | 'CANCELLED' | 'REJECTED', failureReason?: string): Promise<any> {
    if (!['FAILED', 'CANCELLED', 'REJECTED'].includes(newStatus)) {
      throw new ValidationError('Invalid recovery status');
    }

    return runInTransaction(async ({ withdrawalRepo, userRepo, payoutRepo }) => {
      const withdrawal = await withdrawalRepo.findById(withdrawalId);
      if (!withdrawal) throw new NotFoundError(`Withdrawal not found: ${withdrawalId}`);

      // If withdrawal already succeeded, cannot recover
      if (withdrawal.status === 'SUCCESS') throw new ValidationError('Cannot recover a successful withdrawal');

      // Idempotency key for reversal
      const reversalKey = `withdrawal-reversal:${withdrawalId}`;

      // If reversal already exists, treat as idempotent
      const existingReversal = await payoutRepo.findByIdempotencyKey(reversalKey);
      if (existingReversal) {
        // Still update withdrawal status if needed
        if (withdrawal.status !== newStatus) {
          await withdrawalRepo.updateStatus(withdrawalId, newStatus, new Date(), failureReason ?? null);
        }
        return withdrawalRepo.findById(withdrawalId);
      }

      // Create reversal ledger entry (credit back positive amount)
      const amount = new Decimal(withdrawal.amount.toString());
      const amountStr = amount.toFixed(2); // positive credit

      try {
        await payoutRepo.createTransaction({
          userId: withdrawal.userId,
          withdrawalId: withdrawal.id,
          type: 'WITHDRAWAL_REVERSAL',
          amount: amountStr,
          status: 'SUCCESS',
          idempotencyKey: reversalKey,
        });
      } catch (err) {
        if (err instanceof DuplicateIdempotencyKeyError) {
          // someone else already applied reversal concurrently — treat as idempotent
          // ensure withdrawal status is updated
          if (withdrawal.status !== newStatus) {
            await withdrawalRepo.updateStatus(withdrawalId, newStatus, new Date(), failureReason ?? null);
          }
          return withdrawalRepo.findById(withdrawalId);
        }
        throw err;
      }

      // Atomically restore user's withdrawableBalance
      await userRepo.incrementWithdrawableBalance(withdrawal.userId, amountStr);

      // Update withdrawal status and processedAt/failureReason
      await withdrawalRepo.updateStatus(withdrawalId, newStatus, new Date(), failureReason ?? null);

      return withdrawalRepo.findById(withdrawalId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
