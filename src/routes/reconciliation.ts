import { Router } from 'express';
import { ReconciliationController } from '../controllers/reconciliationController';

const router = Router();
const controller = new ReconciliationController();

router.patch('/:saleId', controller.reconcile);

export default router;
