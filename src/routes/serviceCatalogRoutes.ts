import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
} from '../controllers/serviceCatalogController';
import { authenticate } from '../middleware/authMiddleware';

const router = Router();

// Read services (available for forms/billing/requisition and management)
router.get('/', getServices);

// Create, Update, Delete service (authenticated)
router.post('/', authenticate, createService);
router.put('/:id', authenticate, updateService);
router.delete('/:id', authenticate, deleteService);

export default router;
