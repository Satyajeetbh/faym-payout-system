import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ReconciliationService } from '../services/reconciliationService';
import { ValidationError } from '../errors/domainErrors';

const reconcileSchema = z.object({ status: z.enum(['APPROVED', 'REJECTED']) });

export class ReconciliationController {
  private service: ReconciliationService;

  constructor(service?: ReconciliationService) {
    this.service = service ?? new ReconciliationService();
  }

  reconcile = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { saleId } = req.params;
      if (!saleId) throw new ValidationError('Missing saleId');
      const parsed = reconcileSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid request', parsed.error.format());
      const result = await this.service.reconcileSale(saleId, parsed.data.status as any);
      res.status(200).json({ success: true, data: { result } });
    } catch (err) {
      next(err);
    }
  };
}
