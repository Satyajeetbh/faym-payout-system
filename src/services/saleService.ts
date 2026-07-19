import { z } from 'zod';
import type { Sale } from '@prisma/client';
import { SaleRepository } from '../repositories/saleRepository';
import { NotFoundError, ValidationError } from '../errors/domainErrors';

// Zod schemas for input validation
const createSaleSchema = z.object({
  userId: z.string().uuid(),
  brand: z.string().min(1),
  // earning represented as string with 2 decimal places (e.g. "12.34")
  earning: z
    .string()
    .regex(/^\d+(?:\.\d{1,2})?$/)
    .transform((s: string) => s),
});

const listSalesSchema = z.object({
  userId: z.string().uuid().optional(),
  skip: z.number().int().nonnegative().optional(),
  take: z.number().int().positive().optional(),
});

export class SaleService {
  private repo: SaleRepository;

  constructor(repo?: SaleRepository) {
    this.repo = repo ?? new SaleRepository();
  }

  // Create a sale after validating inputs
  async createSale(input: unknown): Promise<Sale> {
    const parsed = createSaleSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid createSale payload', parsed.error.format());
    }

    const { userId, brand, earning } = parsed.data;

    // Persist via repository. Repository accepts Prisma.SaleCreateInput; connect user by id.
    const created = await this.repo.create({ user: { connect: { id: userId } }, brand, earning });
    return created;
  }

  // Retrieve a sale by id
  async getSaleById(id: string): Promise<Sale> {
    // Basic validation
    if (!id || typeof id !== 'string') throw new ValidationError('Invalid id');

    const sale = await this.repo.findById(id);
    if (!sale) throw new NotFoundError(`Sale not found: ${id}`);
    return sale;
  }

  // List sales with optional filters
  async listSales(options: unknown): Promise<Sale[]> {
    const parsed = listSalesSchema.safeParse(options ?? {});
    if (!parsed.success)
      throw new ValidationError('Invalid listSales options', parsed.error.format());

    const { userId, skip, take } = parsed.data;
    return this.repo.list({ userId, skip, take });
  }
}
