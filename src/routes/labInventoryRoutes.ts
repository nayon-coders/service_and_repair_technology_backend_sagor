import { Router } from 'express';
import { 
  getLabPartsHandler,
  getLabInsHandler, 
  getLabInByIdHandler, 
  createLabInHandler, 
  updateLabInHandler, 
  deleteLabInHandler, 
  bulkDeleteLabInsHandler, 
  exportLabInsCsvHandler,
  getLabOutsHandler, 
  getLabOutByIdHandler, 
  createLabOutHandler, 
  updateLabOutHandler, 
  deleteLabOutHandler, 
  bulkDeleteLabOutsHandler, 
  exportLabOutsCsvHandler
} from '../controllers/labInventoryController';
import { authenticate, requirePermission, requireAnyPermission } from '../middleware/authMiddleware';

const router = Router();

// Require login for all lab service endpoints
router.use(authenticate);

// Parts catalog (for dropdown selectors in Lab In, Lab Out, Bill Voucher, Requisition)
router.get(
  '/parts',
  requireAnyPermission(
    'service.lab-in.view',
    'service.lab-out.view',
    'customer.corporate.bill.view',
    'customer.non-corporate.bill.view',
    'customer.corporate.requisition.view',
    'customer.non-corporate.requisition.view'
  ),
  getLabPartsHandler
);

// ==========================================
// LAB IN ROUTES (/service/lab-in)
// ==========================================
router.get('/in/export/csv', requirePermission('service.lab-in.view'), exportLabInsCsvHandler);
router.post('/in/bulk-delete', requirePermission('service.lab-in.delete'), bulkDeleteLabInsHandler);
router.get('/in', requirePermission('service.lab-in.view'), getLabInsHandler);
router.get('/in/:id', requirePermission('service.lab-in.view'), getLabInByIdHandler);
router.post('/in', requirePermission('service.lab-in.create'), createLabInHandler);
router.put('/in/:id', requirePermission('service.lab-in.edit'), updateLabInHandler);
router.delete('/in/:id', requirePermission('service.lab-in.delete'), deleteLabInHandler);

// ==========================================
// LAB OUT ROUTES (/service/lab-out)
// ==========================================
router.get('/out/export/csv', requirePermission('service.lab-out.view'), exportLabOutsCsvHandler);
router.post('/out/bulk-delete', requirePermission('service.lab-out.delete'), bulkDeleteLabOutsHandler);
router.get('/out', requirePermission('service.lab-out.view'), getLabOutsHandler);
router.get('/out/:id', requirePermission('service.lab-out.view'), getLabOutByIdHandler);
router.post('/out', requirePermission('service.lab-out.create'), createLabOutHandler);
router.put('/out/:id', requirePermission('service.lab-out.edit'), updateLabOutHandler);
router.delete('/out/:id', requirePermission('service.lab-out.delete'), deleteLabOutHandler);

export default router;

