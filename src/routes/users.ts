import { Router } from 'express';
import { UserController } from '../controllers/userController';

const router = Router();
const controller = new UserController();

router.post('/', controller.create);
router.get('/:id', controller.getById);

export default router;
