import prisma from '../prisma/client';
import { PrismaClient, Prisma, SaleStatus } from '@prisma/client';
import type { Sale } from '@prisma/client';

// Repositories may accept a transaction-bound Prisma client from services.
export class SaleRepository {
  private client: PrismaClient | Prisma.TransactionClient;

  constructor(client?: PrismaClient | Prisma.TransactionClient) {
    this.client = client ?? prisma;
  }

  // Create a new sale
  async create(data: Prisma.SaleCreateInput): Promise<Sale> {
    return this.client.sale.create({ data });
  }

  // Find sale by id
  async findById(id: string): Promise<Sale | null> {
    return this.client.sale.findUnique({ where: { id } });
  }

  // List sales optionally filtered by userId, with pagination
  async list(options?: { userId?: string; skip?: number; take?: number }): Promise<Sale[]> {
    const where: Prisma.SaleWhereInput = {};
    if (options?.userId) where.userId = options.userId;
    return this.client.sale.findMany({
      where,
      skip: options?.skip,
      take: options?.take,
      orderBy: { createdAt: 'desc' },
    });
  }

  // Find pending sales (optionally limit batch size)
  async findPendingSales(limit?: number): Promise<Sale[]> {
    return this.client.sale.findMany({
      where: { status: SaleStatus.PENDING },
      take: limit ?? undefined,
      orderBy: { createdAt: 'asc' },
    });
  }

  // Mark advance as paid and set advanceAmount
  // Business logic decides the amount; repository only persists it.
  async markAdvancePaid(
    saleId: string,
    advanceAmount: Prisma.Decimal | string | number,
  ): Promise<Sale> {
    return this.client.sale.update({
      where: { id: saleId },
      data: { advancePaid: true, advanceAmount },
    });
  }

  // Update sale status and optionally set reconciledAt (service decides when to provide reconciledAt)
  async updateStatus(
    saleId: string,
    status: SaleStatus,
    reconciledAt?: Date | null,
  ): Promise<Sale> {
    const data = reconciledAt !== undefined ? { status, reconciledAt } : { status };
    return this.client.sale.update({ where: { id: saleId }, data });
  }
}
