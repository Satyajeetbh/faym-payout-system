import { Router } from 'express';
import { WithdrawalController } from '../controllers/withdrawalController';

const router = Router();
const controller = new WithdrawalController();

router.post('/', controller.request);
router.post('/:id/recover', controller.recover);

export default router;
