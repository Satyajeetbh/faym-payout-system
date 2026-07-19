import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { SaleRepository } from '../repositories/saleRepository';
import { UserRepository } from '../repositories/userRepository';
import { PayoutTransactionRepository } from '../repositories/payoutTransactionRepository';
import { runInTransaction } from '../repositories/transactionManager';
import { DuplicateIdempotencyKeyError } from '../errors/repositoryErrors';
import { NotFoundError } from '../errors/domainErrors';

export class AdvancePayoutService {
  private saleRepo: SaleRepository;

  constructor(saleRepo?: SaleRepository) {
    this.saleRepo = saleRepo ?? new SaleRepository();
  }

  // Process pending sales in batches. Each sale is processed in its own transaction to ensure isolation.
  async processPendingSales(batchSize?: number): Promise<{
    processed: number;
    skipped: number;
    errors: Array<{ saleId: string; error: string }>;
  }> {
    const pending = await this.saleRepo.findPendingSales(batchSize);
    let processed = 0;
    let skipped = 0;
    const errors: Array<{ saleId: string; error: string }> = [];

    for (const sale of pending) {
      try {
        const result = await this.processSale(sale.id);
        if (result === 'processed') processed += 1;
        else skipped += 1;
      } catch (err: any) {
        errors.push({ saleId: sale.id, error: String(err?.message ?? err) });
      }
    }

    return { processed, skipped, errors };
  }

  // Process a single sale atomically inside a transaction.
  async processSale(saleId: string): Promise<'processed' | 'skipped'> {
    return runInTransaction(
      async ({ saleRepo, userRepo, payoutRepo }) => {
        // Re-fetch sale inside transaction to get current state.
        const sale = await saleRepo.findById(saleId);
        if (!sale) throw new NotFoundError(`Sale not found: ${saleId}`);

        // Skip if not pending or advance already paid
        if (sale.status !== 'PENDING' || sale.advancePaid) return 'skipped';

        // Also skip if the sale has already been reconciled (reconciledAt set)
        if (sale.reconciledAt) return 'skipped';

        // Calculate 10% advance using Decimal to avoid floating point
        // Ensure we use string representations to preserve precision
        const earningDecimal = new Decimal(sale.earning.toString());
        const advanceAmountDecimal = earningDecimal
          .mul(new Decimal('0.10'))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const advanceAmountStr = advanceAmountDecimal.toFixed(2);

        // Deterministic idempotency key
        // We use a deterministic key format so repeated executions produce the same key
        // (e.g. `advance:sale:{saleId}`). The DB unique index on idempotencyKey plus
        // this deterministic key prevents duplicate ledger entries across retries.
        const idempotencyKey = `advance:sale:${saleId}`;

        // Create ledger entry. If idempotency key already exists, treat as already processed.
        try {
          await payoutRepo.createTransaction({
            userId: sale.userId,
            saleId: sale.id,
            type: 'ADVANCE',
            amount: advanceAmountStr,
            status: 'SUCCESS',
            idempotencyKey,
          });
        } catch (err) {
          if (err instanceof DuplicateIdempotencyKeyError) {
            // Another execution already created the advance; idempotent skip
            return 'skipped';
          }
          throw err;
        }

        // Verify user exists before incrementing balance
        const user = await userRepo.findById(sale.userId);
        if (!user) throw new NotFoundError(`User not found: ${sale.userId}`);

        // Atomically increment user's withdrawableBalance using repository method
        await userRepo.incrementWithdrawableBalance(user.id, advanceAmountStr);

        // Mark sale as advancePaid and store advanceAmount
        await saleRepo.markAdvancePaid(sale.id, advanceAmountStr);

        // All done in transaction; commit
        return 'processed';
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
