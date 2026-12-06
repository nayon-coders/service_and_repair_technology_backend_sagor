import { Router } from 'express';
import {
  getRequisitionsHandler,
  getNextEstimateNoHandler,
  getRequisitionByIdHandler,
  createRequisitionHandler,
  updateRequisitionHandler,
  deleteRequisitionHandler,
  bulkDeleteRequisitionsHandler,
  exportRequisitionsCsvHandler,
} from '../controllers/requisitionController';
import { authenticate, requireCustomerTypePermission } from '../middleware/authMiddleware';

const router = Router();

router.use(authenticate);

router.get('/next-number', requireCustomerTypePermission('requisition', 'view'), getNextEstimateNoHandler);
router.get('/export/csv', requireCustomerTypePermission('requisition', 'view'), exportRequisitionsCsvHandler);
router.post('/bulk-delete', requireCustomerTypePermission('requisition', 'delete'), bulkDeleteRequisitionsHandler);

router.get('/', requireCustomerTypePermission('requisition', 'view'), getRequisitionsHandler);
router.get('/:id', requireCustomerTypePermission('requisition', 'view'), getRequisitionByIdHandler);
router.post('/', requireCustomerTypePermission('requisition', 'create'), createRequisitionHandler);
router.put('/:id', requireCustomerTypePermission('requisition', 'edit'), updateRequisitionHandler);
router.delete('/:id', requireCustomerTypePermission('requisition', 'delete'), deleteRequisitionHandler);

export default router;

