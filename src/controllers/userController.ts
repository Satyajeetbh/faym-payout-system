import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { UserRepository } from '../repositories/userRepository';
import { ValidationError, NotFoundError } from '../errors/domainErrors';

const createSchema = z.object({ username: z.string().min(1) });

export class UserController {
  private repo: UserRepository;

  constructor(repo?: UserRepository) {
    this.repo = repo ?? new UserRepository();
  }

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid request', parsed.error.format());
      const user = await this.repo.create({ username: parsed.data.username });
      res.status(201).json({ success: true, data: user });
    } catch (err) {
      next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      if (!id) throw new ValidationError('Missing id');
      const user = await this.repo.findById(id);
      if (!user) throw new NotFoundError(`User not found: ${id}`);
      res.status(200).json({ success: true, data: user });
    } catch (err) {
      next(err);
    }
  };
}
