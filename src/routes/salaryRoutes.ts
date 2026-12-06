import { Router } from 'express';
import { 
  getSalaryRecordsHandler, 
  getSalaryRecordByIdHandler, 
  createSalaryRecordHandler, 
  updateSalaryRecordHandler, 
  deleteSalaryRecordHandler, 
  bulkDeleteSalaryRecordsHandler, 
  exportSalaryCsvHandler,
  exportSalaryExcelHandler 
} from '../controllers/salaryController';
import { authenticate, requirePermission } from '../middleware/authMiddleware';

const router = Router();

router.use(authenticate);

// Export CSV & Styled Salary Sheet Excel (.xlsx)
router.get('/export/csv', requirePermission('management.salary.view'), exportSalaryCsvHandler);
router.get('/export/excel', requirePermission('management.salary.view'), exportSalaryExcelHandler);

// Bulk Delete
router.post('/bulk-delete', requirePermission('management.salary.delete'), bulkDeleteSalaryRecordsHandler);

// CRUD
router.get('/', requirePermission('management.salary.view'), getSalaryRecordsHandler);
router.get('/:id', requirePermission('management.salary.view'), getSalaryRecordByIdHandler);
router.post('/', requirePermission('management.salary.create'), createSalaryRecordHandler);
router.put('/:id', requirePermission('management.salary.edit'), updateSalaryRecordHandler);
router.delete('/:id', requirePermission('management.salary.delete'), deleteSalaryRecordHandler);

export default router;

