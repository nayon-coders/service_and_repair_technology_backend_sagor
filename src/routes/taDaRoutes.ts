import { Router } from 'express';
import {
  getTaDaBillsHandler,
  getNextTaDaBillNoHandler,
  getTaDaBillByIdHandler,
  createTaDaBillHandler,
  updateTaDaBillHandler,
  deleteTaDaBillHandler,
  bulkDeleteTaDaBillsHandler,
  exportTaDaCsvHandler,
  exportTaDaExcelHandler,
  exportSingleTaDaExcelHandler,
} from '../controllers/taDaController';
import { authenticate, requirePermission } from '../middleware/authMiddleware';

const router = Router();

router.use(authenticate);

router.get('/next-number', requirePermission('management.ta-da.view'), getNextTaDaBillNoHandler);
router.get('/export/csv', requirePermission('management.ta-da.view'), exportTaDaCsvHandler);
router.get('/export/excel', requirePermission('management.ta-da.view'), exportTaDaExcelHandler);
router.post('/bulk-delete', requirePermission('management.ta-da.delete'), bulkDeleteTaDaBillsHandler);

router.get('/', requirePermission('management.ta-da.view'), getTaDaBillsHandler);
router.get('/:id/export/excel', requirePermission('management.ta-da.view'), exportSingleTaDaExcelHandler);
router.get('/:id', requirePermission('management.ta-da.view'), getTaDaBillByIdHandler);
router.post('/', requirePermission('management.ta-da.create'), createTaDaBillHandler);
router.put('/:id', requirePermission('management.ta-da.edit'), updateTaDaBillHandler);
router.delete('/:id', requirePermission('management.ta-da.delete'), deleteTaDaBillHandler);

export default router;

