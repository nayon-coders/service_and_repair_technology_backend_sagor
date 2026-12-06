import { Router } from 'express';
import {
  getVouchersHandler,
  getNextVoucherNoHandler,
  getVoucherByIdHandler,
  createVoucherHandler,
  updateVoucherHandler,
  deleteVoucherHandler,
  bulkDeleteVouchersHandler,
  exportVouchersCsvHandler,
} from '../controllers/voucherController';
import { authenticate, requireCustomerTypePermission } from '../middleware/authMiddleware';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Next voucher number generator helper
router.get('/next-number', requireCustomerTypePermission('bill', 'view'), getNextVoucherNoHandler);

// CSV Export (placed before /:id)
router.get('/export/csv', requireCustomerTypePermission('bill', 'view'), exportVouchersCsvHandler);

// Bulk deletion
router.post('/bulk-delete', requireCustomerTypePermission('bill', 'delete'), bulkDeleteVouchersHandler);

// Standard CRUD
router.get('/', requireCustomerTypePermission('bill', 'view'), getVouchersHandler);
router.get('/:id', requireCustomerTypePermission('bill', 'view'), getVoucherByIdHandler);
router.post('/', requireCustomerTypePermission('bill', 'create'), createVoucherHandler);
router.put('/:id', requireCustomerTypePermission('bill', 'edit'), updateVoucherHandler);
router.delete('/:id', requireCustomerTypePermission('bill', 'delete'), deleteVoucherHandler);

export default router;

