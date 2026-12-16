import { Router } from 'express';
import { verifyToken } from '../../middlewares/auth.js';
import * as controller from './ai.controller.js';
const router = Router();
router.post('/ai/assist', verifyToken, controller.assist);
export default router;
