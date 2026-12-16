import { Router } from 'express';
import { verifyToken, verifyOperator } from '../../middlewares/auth.js';
import * as controller from './operator.controller.js';
const router = Router();
router.get('/operator/stats', verifyToken, verifyOperator, controller.stats);
export default router;
