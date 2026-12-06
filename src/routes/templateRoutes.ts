import { Router } from 'express';
import { getProblemTemplates, updateProblemTemplates } from '../controllers/templateController';
import { authenticate, requireAnyPermission } from '../middleware/authMiddleware';

const router = Router();

// Public / Authenticated read, permission-enforced write
router.get('/', getProblemTemplates);
router.post(
  '/',
  authenticate,
  requireAnyPermission(
    'settings.problem-templates.create',
    'settings.problem-templates.edit',
    'settings.problem-templates.delete'
  ),
  updateProblemTemplates
);

export default router;
