import { Router } from 'express';
import { getStats } from '../controllers/dashboardController';
import { authenticate, requirePermission } from '../middleware/authMiddleware';

const router = Router();

router.get('/stats', authenticate, requirePermission('dashboard.view'), getStats);

export default router;

