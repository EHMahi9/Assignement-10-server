import { Router } from 'express';
import { verifyToken, verifyUser } from '../../middlewares/auth.js';
import * as controller from './payment.controller.js';
const router = Router();
router.post('/payments/success', controller.success);
router.post('/payments/fail', controller.fail);
router.post('/payments/cancel', controller.cancel);
router.get('/payments/my', verifyToken, verifyUser, controller.mine);
export default router;
