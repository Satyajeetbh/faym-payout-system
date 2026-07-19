import { Request, Response, NextFunction } from 'express';
import { AdvancePayoutService } from '../services/advancePayoutService';
import { z } from 'zod';
import { ValidationError } from '../errors/domainErrors';

const processSchema = z.object({ batchSize: z.number().int().positive().optional() });

export class AdvancePayoutController {
  private service: AdvancePayoutService;

  constructor(service?: AdvancePayoutService) {
    this.service = service ?? new AdvancePayoutService();
  }

  process = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = processSchema.safeParse(req.body ?? {});
      if (!parsed.success) throw new ValidationError('Invalid request', parsed.error.format());
      const result = await this.service.processPendingSales(parsed.data.batchSize);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}
