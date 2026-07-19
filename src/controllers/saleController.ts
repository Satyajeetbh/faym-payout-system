import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { SaleService } from '../services/saleService';
import { ValidationError } from '../errors/domainErrors';

const createSaleSchema = z.object({
  userId: z.string().uuid(),
  brand: z.string().min(1),
  earning: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
});

const listSalesSchema = z.object({
  userId: z.string().uuid().optional(),
  skip: z.number().int().nonnegative().optional(),
  take: z.number().int().positive().optional(),
});

export class SaleController {
  private service: SaleService;

  constructor(service?: SaleService) {
    this.service = service ?? new SaleService();
  }

  createSale = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createSaleSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid request', parsed.error.format());
      const sale = await this.service.createSale(parsed.data);
      res.status(201).json({ success: true, data: sale });
    } catch (err) {
      next(err);
    }
  };

  getSale = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      if (!id) throw new ValidationError('Missing id parameter');
      const sale = await this.service.getSaleById(id);
      res.status(200).json({ success: true, data: sale });
    } catch (err) {
      next(err);
    }
  };

  listSales = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = listSalesSchema.safeParse({
        userId: req.query.userId,
        skip: req.query.skip ? Number(req.query.skip) : undefined,
        take: req.query.take ? Number(req.query.take) : undefined,
      });
      if (!parsed.success) throw new ValidationError('Invalid query', parsed.error.format());
      const sales = await this.service.listSales(parsed.data);
      res.status(200).json({ success: true, data: sales });
    } catch (err) {
      next(err);
    }
  };
}
