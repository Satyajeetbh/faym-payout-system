import express from 'express';
import dotenv from 'dotenv';

dotenv.config();

const app = express();

// Basic middleware
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ success: true, status: 'ok' });
});

// Mount API routes
import salesRouter from './routes/sales';
import advanceRouter from './routes/advancePayout';
import reconciliationRouter from './routes/reconciliation';
import withdrawalsRouter from './routes/withdrawals';
import usersRouter from './routes/users';

app.use('/api/sales', salesRouter);
app.use('/api/advance-payout', advanceRouter);
app.use('/api/reconciliation', reconciliationRouter);
app.use('/api/withdrawals', withdrawalsRouter);
app.use('/api/users', usersRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Not Found' });
});

// Global error handler - maps domain errors to HTTP status codes
import { ValidationError, NotFoundError } from './errors/domainErrors';
import { DuplicateIdempotencyKeyError } from './errors/repositoryErrors';

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  // eslint-disable-next-line no-console
  console.error(err);

  if (err instanceof ValidationError) {
    return res
      .status(400)
      .json({ success: false, message: err.message, details: (err as any).details });
  }

  if (err instanceof NotFoundError) {
    return res.status(404).json({ success: false, message: err.message });
  }

  if (err instanceof DuplicateIdempotencyKeyError) {
    return res.status(409).json({ success: false, message: err.message });
  }

  // Fallback to 500
  return res.status(500).json({ success: false, message: err.message || 'Internal Server Error' });
});

export default app;
