import { describe, it, expect } from 'vitest';
import { SaleService } from '../../src/services/saleService';
import { NotFoundError, ValidationError } from '../../src/errors/domainErrors';

describe('SaleService', () => {
  it('creates a sale with valid input', async () => {
    const mockRepo = {
      create: async (data: any) => ({ id: 'sale1', ...data }),
    } as any;

    const service = new SaleService(mockRepo as any);

    const sale = await service.createSale({ userId: '11111111-1111-1111-1111-111111111111', brand: 'brand', earning: '12.34' });
    expect(sale).toHaveProperty('id', 'sale1');
  });

  it('throws ValidationError for invalid input', async () => {
    const service = new SaleService();
    await expect(service.createSale({ userId: 'not-uuid', brand: '', earning: 'abc' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('getSaleById throws NotFoundError when sale not found', async () => {
    const mockRepo = { findById: async (id: string) => null } as any;
    const service = new SaleService(mockRepo as any);
    await expect(service.getSaleById('nonexistent')).rejects.toBeInstanceOf(NotFoundError);
  });
});
