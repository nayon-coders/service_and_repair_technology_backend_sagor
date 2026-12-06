import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
} from '../controllers/serviceCatalogController';
import { authenticate, requirePermission } from '../middleware/authMiddleware';

const router = Router();

// Read services (available for forms/billing/requisition and management)
router.get('/', getServices);

// Create, Update, Delete service (permission enforced)
router.post('/', authenticate, requirePermission('service.services.create'), createService);
router.put('/:id', authenticate, requirePermission('service.services.edit'), updateService);
router.delete('/:id', authenticate, requirePermission('service.services.delete'), deleteService);

export default router;
