import { Router } from 'express';
import { verifyToken, verifyAdmin } from '../../middlewares/auth.js';
import * as controller from './crop.controller.js';
const router = Router();
router.get('/crops', controller.list);
router.post('/crops', verifyToken, verifyAdmin, controller.create);
router.patch('/crops/:id', verifyToken, verifyAdmin, controller.edit);
router.delete('/crops/:id', verifyToken, verifyAdmin, controller.remove);
export default router;
