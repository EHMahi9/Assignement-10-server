import { Router } from 'express';
import { verifyToken, verifyUser } from '../../middlewares/auth.js';
import * as controller from './order.controller.js';
const router = Router();
router.post('/orders', verifyToken, verifyUser, controller.create);
router.get('/orders/my', verifyToken, verifyUser, controller.mine);
router.get('/orders/by-tran/:tranId', verifyToken, controller.details);
router.post('/orders/:id/review', verifyToken, verifyUser, controller.addReview);
export default router;
