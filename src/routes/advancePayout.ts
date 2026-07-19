import { Router } from 'express';
import { AdvancePayoutController } from '../controllers/advancePayoutController';

const router = Router();
const controller = new AdvancePayoutController();

router.post('/process', controller.process);

export default router;
