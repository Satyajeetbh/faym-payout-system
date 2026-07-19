import prisma from '../prisma/client';
import { PrismaClient, Prisma } from '@prisma/client';
import type { User } from '@prisma/client';

// Repository responsible for direct User table access.
// No business logic should live here; methods perform small database operations.
// Repositories may receive a transaction-bound Prisma client (Prisma.TransactionClient) from services.
export class UserRepository {
  private client: PrismaClient | Prisma.TransactionClient;

  constructor(client?: PrismaClient | Prisma.TransactionClient) {
    this.client = client ?? prisma;
  }

  // Create a new user
  async create(data: { username: string }): Promise<User> {
    return this.client.user.create({ data });
  }

  // Find user by id
  async findById(id: string): Promise<User | null> {
    return this.client.user.findUnique({ where: { id } });
  }

  // Find user by username
  async findByUsername(username: string): Promise<User | null> {
    return this.client.user.findUnique({ where: { username } });
  }

  // Atomically increment withdrawableBalance by `amount`.
  // Uses Prisma's atomic increment operator to avoid read-modify-write races.
  async incrementWithdrawableBalance(
    userId: string,
    amount: Prisma.Decimal | string | number,
  ): Promise<User> {
    return this.client.user.update({
      where: { id: userId },
      data: { withdrawableBalance: { increment: amount } },
    });
  }

  // Update withdrawableBalance to a new value (kept for completeness)
  async updateWithdrawableBalance(
    userId: string,
    newBalance: Prisma.Decimal | string | number,
  ): Promise<User> {
    return this.client.user.update({
      where: { id: userId },
      data: { withdrawableBalance: newBalance },
    });
  }

  // Update lastWithdrawalAt timestamp
  async updateLastWithdrawalAt(userId: string, timestamp: Date | null): Promise<User> {
    return this.client.user.update({
      where: { id: userId },
      data: { lastWithdrawalAt: timestamp },
    });
  }
}
