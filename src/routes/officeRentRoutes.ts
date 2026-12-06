import { Router } from 'express';
import { 
  getOfficeRentsHandler, 
  getOfficeRentByIdHandler, 
  createOfficeRentHandler, 
  updateOfficeRentHandler, 
  deleteOfficeRentHandler, 
  bulkDeleteOfficeRentsHandler, 
  exportOfficeRentsCsvHandler 
} from '../controllers/officeRentController';
import { authenticate, requirePermission } from '../middleware/authMiddleware';

const router = Router();

// Require login for all office rent operations
router.use(authenticate);

// CSV Export (Must be before /:id)
router.get('/export/csv', requirePermission('management.office-rent.view'), exportOfficeRentsCsvHandler);

// Bulk Delete
router.post('/bulk-delete', requirePermission('management.office-rent.delete'), bulkDeleteOfficeRentsHandler);

// Standard CRUD
router.get('/', requirePermission('management.office-rent.view'), getOfficeRentsHandler);
router.get('/:id', requirePermission('management.office-rent.view'), getOfficeRentByIdHandler);
router.post('/', requirePermission('management.office-rent.create'), createOfficeRentHandler);
router.put('/:id', requirePermission('management.office-rent.edit'), updateOfficeRentHandler);
router.delete('/:id', requirePermission('management.office-rent.delete'), deleteOfficeRentHandler);

export default router;

