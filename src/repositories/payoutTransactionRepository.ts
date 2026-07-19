import prisma from '../prisma/client';
import { PrismaClient, Prisma } from '@prisma/client';
import type { PayoutTransaction } from '@prisma/client';
import { DuplicateIdempotencyKeyError } from '../errors/repositoryErrors';

// Repositories may receive a transaction-bound Prisma client (Prisma.TransactionClient) from services.
export class PayoutTransactionRepository {
  private client: PrismaClient | Prisma.TransactionClient;

  constructor(client?: PrismaClient | Prisma.TransactionClient) {
    this.client = client ?? prisma;
  }

  // Create a ledger entry from simple identifiers.
  // Accepts plain fields (userId, saleId, withdrawalId) and maps to Prisma nested connect inputs.
  // Throws DuplicateIdempotencyKeyError when idempotencyKey uniqueness is violated.
  async createTransaction(data: {
    userId: string;
    saleId?: string;
    withdrawalId?: string;
    type: Prisma.Prisma__PayoutTransactionClient<any, any> extends never ? string : string; // kept as string for compile
    amount: Prisma.Decimal | string | number;
    status: string;
    idempotencyKey?: string;
    metadata?: Prisma.InputJsonValue | null;
  }): Promise<PayoutTransaction> {
    const payload: Prisma.PayoutTransactionCreateInput = {
      user: { connect: { id: data.userId } },
      type: data.type as any,
      amount: data.amount as any,
      status: data.status as any,
      idempotencyKey: data.idempotencyKey,
      metadata: data.metadata as any,
      ...(data.saleId ? { sale: { connect: { id: data.saleId } } } : {}),
      ...(data.withdrawalId ? { withdrawal: { connect: { id: data.withdrawalId } } } : {}),
    } as Prisma.PayoutTransactionCreateInput;

    try {
      return await this.client.payoutTransaction.create({ data: payload });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        if (String(err.meta?.target).includes('idempotencyKey')) {
          throw new DuplicateIdempotencyKeyError();
        }
      }
      throw err;
    }
  }

  // Find by id
  async findById(id: string): Promise<PayoutTransaction | null> {
    return this.client.payoutTransaction.findUnique({ where: { id } });
  }

  // Find by idempotency key
  async findByIdempotencyKey(key: string): Promise<PayoutTransaction | null> {
    return this.client.payoutTransaction.findUnique({ where: { idempotencyKey: key } });
  }

  // List transactions for a user with pagination
  async listByUser(
    userId: string,
    options?: { skip?: number; take?: number },
  ): Promise<PayoutTransaction[]> {
    return this.client.payoutTransaction.findMany({
      where: { userId },
      skip: options?.skip,
      take: options?.take,
      orderBy: { createdAt: 'desc' },
    });
  }

  // List transactions for a sale
  async listBySale(saleId: string): Promise<PayoutTransaction[]> {
    return this.client.payoutTransaction.findMany({
      where: { saleId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // List transactions for a withdrawal
  async listByWithdrawal(withdrawalId: string): Promise<PayoutTransaction[]> {
    return this.client.payoutTransaction.findMany({
      where: { withdrawalId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
