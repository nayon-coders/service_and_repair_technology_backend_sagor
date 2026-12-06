import { Router } from 'express';
import { 
  getEmployeesHandler, 
  getEmployeeByIdHandler, 
  createEmployeeHandler, 
  updateEmployeeHandler, 
  deleteEmployeeHandler, 
  bulkDeleteEmployeesHandler, 
  exportEmployeesCsvHandler,
  getNextEmployeeIdHandler
} from '../controllers/employeeController';
import { authenticate, requirePermission, requireAnyPermission } from '../middleware/authMiddleware';

const router = Router();

// Require login
router.use(authenticate);

// Auto-generated employee ID
router.get('/next-id', requirePermission('employee.view'), getNextEmployeeIdHandler);

// CSV Export (before /:id)
router.get('/export/csv', requirePermission('employee.view'), exportEmployeesCsvHandler);

// Bulk Delete
router.post('/bulk-delete', requirePermission('employee.delete'), bulkDeleteEmployeesHandler);

// CRUD (GET / also supports employee dropdown selectors in Salary, TA/DA, Gate Pass, and Roles & Users)
router.get(
  '/',
  requireAnyPermission(
    'employee.view',
    'management.salary.view',
    'management.ta-da.view',
    'customer.corporate.gate-pass.view',
    'customer.non-corporate.gate-pass.view',
    'settings.roles.view'
  ),
  getEmployeesHandler
);
router.get('/:id', requirePermission('employee.view'), getEmployeeByIdHandler);
router.post('/', requirePermission('employee.create'), createEmployeeHandler);
router.put('/:id', requirePermission('employee.edit'), updateEmployeeHandler);
router.delete('/:id', requirePermission('employee.delete'), deleteEmployeeHandler);

export default router;

