import { Router } from 'express';
import { SaleController } from '../controllers/saleController';

const router = Router();
const controller = new SaleController();

router.post('/', controller.createSale);
router.get('/', controller.listSales);
router.get('/:id', controller.getSale);

export default router;
