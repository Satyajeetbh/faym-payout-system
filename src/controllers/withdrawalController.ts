import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { WithdrawalService } from '../services/withdrawalService';
import { ValidationError } from '../errors/domainErrors';

const requestSchema = z.object({ userId: z.string().uuid(), amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/) });
const recoverSchema = z.object({ status: z.enum(['FAILED', 'CANCELLED', 'REJECTED']), failureReason: z.string().optional() });

export class WithdrawalController {
  private service: WithdrawalService;

  constructor(service?: WithdrawalService) {
    this.service = service ?? new WithdrawalService();
  }

  request = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = requestSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid request', parsed.error.format());
      const { userId, amount } = parsed.data;
      const withdrawal = await this.service.requestWithdrawal(userId, amount);
      res.status(201).json({ success: true, data: withdrawal });
    } catch (err) {
      next(err);
    }
  };

  recover = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      if (!id) throw new ValidationError('Missing id');
      const parsed = recoverSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid request', parsed.error.format());
      const result = await this.service.recoverWithdrawal(id, parsed.data.status as any, parsed.data.failureReason);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}
