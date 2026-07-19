import prisma from '../prisma/client';
import { PrismaClient, Prisma } from '@prisma/client';
import type { Withdrawal } from '@prisma/client';
import { WithdrawalStatus } from '@prisma/client';

// Repositories may receive a transaction-bound Prisma client (Prisma.TransactionClient) from services.
export class WithdrawalRepository {
  private client: PrismaClient | Prisma.TransactionClient;

  constructor(client?: PrismaClient | Prisma.TransactionClient) {
    this.client = client ?? prisma;
  }

  // Create a withdrawal record (operational)
  async create(data: {
    userId: string;
    amount: Prisma.Decimal | string | number;
    requestedAt?: Date;
  }): Promise<Withdrawal> {
    const payload: Prisma.WithdrawalCreateInput = {
      user: { connect: { id: data.userId } },
      amount: data.amount,
      requestedAt: data.requestedAt ?? new Date(),
    };
    return this.client.withdrawal.create({ data: payload });
  }

  // Find withdrawal by id
  async findById(id: string): Promise<Withdrawal | null> {
    return this.client.withdrawal.findUnique({ where: { id } });
  }

  // List withdrawals for a user
  async listByUser(
    userId: string,
    options?: { skip?: number; take?: number },
  ): Promise<Withdrawal[]> {
    return this.client.withdrawal.findMany({
      where: { userId },
      skip: options?.skip,
      take: options?.take,
      orderBy: { requestedAt: 'desc' },
    });
  }

  // Update withdrawal status and optional processedAt/failureReason
  async updateStatus(
    id: string,
    status: WithdrawalStatus,
    processedAt?: Date | null,
    failureReason?: string | null,
  ): Promise<Withdrawal> {
    const updateData = {
      status,
      ...(processedAt !== undefined ? { processedAt } : {}),
      ...(failureReason !== undefined ? { failureReason } : {}),
    };
    return this.client.withdrawal.update({ where: { id }, data: updateData });
  }
}
