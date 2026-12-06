import { Router } from 'express';
import {
  getRoles,
  createRoleHandler,
  updateRoleHandler,
  deleteRoleHandler,
  getPermissions,
  getUsersHandler,
  createUserHandler,
  updateUserHandler,
  deleteUserHandler,
} from '../controllers/adminController';
import { authenticate, requirePermission } from '../middleware/authMiddleware';

const router = Router();

router.use(authenticate);

// Roles & Permissions CRUD
router.get('/roles', requirePermission('settings.roles.view'), getRoles);
router.post('/roles', requirePermission('settings.roles.create'), createRoleHandler);
router.put('/roles/:id', requirePermission('settings.roles.edit'), updateRoleHandler);
router.delete('/roles/:id', requirePermission('settings.roles.delete'), deleteRoleHandler);

router.get('/permissions', requirePermission('settings.roles.view'), getPermissions);

// User / Employee Portal Login Accounts CRUD
router.get('/users', requirePermission('settings.roles.view'), getUsersHandler);
router.post('/users', requirePermission('settings.roles.create'), createUserHandler);
router.put('/users/:id', requirePermission('settings.roles.edit'), updateUserHandler);
router.delete('/users/:id', requirePermission('settings.roles.delete'), deleteUserHandler);

export default router;
