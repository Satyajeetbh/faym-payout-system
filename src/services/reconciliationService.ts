import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { SaleRepository } from '../repositories/saleRepository';
import { UserRepository } from '../repositories/userRepository';
import { PayoutTransactionRepository } from '../repositories/payoutTransactionRepository';
import { runInTransaction } from '../repositories/transactionManager';
import { DuplicateIdempotencyKeyError } from '../errors/repositoryErrors';
import { NotFoundError, ValidationError } from '../errors/domainErrors';

export type ReconcileStatus = 'APPROVED' | 'REJECTED';

export class ReconciliationService {
  private saleRepo: SaleRepository;

  constructor(saleRepo?: SaleRepository) {
    this.saleRepo = saleRepo ?? new SaleRepository();
  }

  // Reconcile a single sale to APPROVED or REJECTED.
  async reconcileSale(saleId: string, status: ReconcileStatus): Promise<'reconciled' | 'noop'> {
    return runInTransaction<'reconciled' | 'noop'>(
      async ({ saleRepo, userRepo, payoutRepo }) => {
        // Re-fetch sale inside transaction
        const sale = await saleRepo.findById(saleId);
        if (!sale) throw new NotFoundError(`Sale not found: ${saleId}`);

        // Must be PENDING and not already reconciled
        if (sale.status !== 'PENDING')
          throw new ValidationError('Sale status must be PENDING to reconcile');
        if (sale.reconciledAt) throw new ValidationError('Sale already reconciled');

        const userId = sale.userId;

        if (status === 'APPROVED') {
          // remaining payout = earning - advanceAmount
          const earning = new Decimal(sale.earning.toString());
          const advancePaid = new Decimal(sale.advanceAmount?.toString() ?? '0');
          const remaining = earning.minus(advancePaid).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

          // If remaining is positive, create FINAL ledger entry and credit user
          if (remaining.gt(0)) {
            const amountStr = remaining.toFixed(2);
            const idempotencyKey = `final:sale:${saleId}`;
            try {
              await payoutRepo.createTransaction({
                userId,
                saleId: sale.id,
                type: 'FINAL',
                amount: amountStr,
                status: 'SUCCESS',
                idempotencyKey,
              });
            } catch (err) {
              if (err instanceof DuplicateIdempotencyKeyError) {
                // already applied; treat as idempotent noop for the ledger step
              } else {
                throw err;
              }
            }

            // Credit user's withdrawableBalance atomically
            await userRepo.incrementWithdrawableBalance(userId, amountStr);
          }

          // Update sale status and reconciledAt
          await saleRepo.updateStatus(sale.id, 'APPROVED', new Date());

          return 'reconciled';
        }

        // status === 'REJECTED'
        // If advanceAmount > 0 create negative ADJUSTMENT and decrement user's balance
        const advanceAmt = new Decimal(sale.advanceAmount?.toString() ?? '0');
        if (advanceAmt.gt(0)) {
          const adjustmentAmount = advanceAmt.negated().toFixed(2); // negative amount
          const idempotencyKey = `adjustment:sale:${saleId}`;
          try {
            await payoutRepo.createTransaction({
              userId,
              saleId: sale.id,
              type: 'ADJUSTMENT',
              amount: adjustmentAmount,
              status: 'SUCCESS',
              idempotencyKey,
            });
          } catch (err) {
            if (err instanceof DuplicateIdempotencyKeyError) {
              // idempotent: already adjusted
            } else {
              throw err;
            }
          }

          // Atomically decrement user's withdrawable balance by advanceAmt
          // We use increment with negative amount to ensure atomic update via repository helper
          await userRepo.incrementWithdrawableBalance(userId, adjustmentAmount);
        }

        await saleRepo.updateStatus(sale.id, 'REJECTED', new Date());

        return 'reconciled';
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
