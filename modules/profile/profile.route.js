import { Router } from 'express';
import { verifyToken } from '../../middlewares/auth.js';
import * as controller from './profile.controller.js';
const router = Router();
router.get('/session/token', controller.session);
router.patch('/profile', verifyToken, controller.update);
export default router;
