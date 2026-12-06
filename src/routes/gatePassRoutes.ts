import { Router } from 'express';
import {
  getGatePassesHandler,
  getNextGatePassNoHandler,
  getGatePassByIdHandler,
  createGatePassHandler,
  updateGatePassHandler,
  deleteGatePassHandler,
  bulkDeleteGatePassesHandler,
  exportGatePassesCsvHandler,
} from '../controllers/gatePassController';
import { authenticate, requireCustomerTypePermission } from '../middleware/authMiddleware';

const router = Router();

router.use(authenticate);

router.get('/next-number', requireCustomerTypePermission('gate-pass', 'view'), getNextGatePassNoHandler);
router.get('/export/csv', requireCustomerTypePermission('gate-pass', 'view'), exportGatePassesCsvHandler);
router.post('/bulk-delete', requireCustomerTypePermission('gate-pass', 'delete'), bulkDeleteGatePassesHandler);

router.get('/', requireCustomerTypePermission('gate-pass', 'view'), getGatePassesHandler);
router.get('/:id', requireCustomerTypePermission('gate-pass', 'view'), getGatePassByIdHandler);
router.post('/', requireCustomerTypePermission('gate-pass', 'create'), createGatePassHandler);
router.put('/:id', requireCustomerTypePermission('gate-pass', 'edit'), updateGatePassHandler);
router.delete('/:id', requireCustomerTypePermission('gate-pass', 'delete'), deleteGatePassHandler);

export default router;

