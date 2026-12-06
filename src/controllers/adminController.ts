import { Request, Response, NextFunction } from 'express';
import {
  getAllRoles,
  createRole,
  updateRole,
  deleteRole,
  getAllPermissions,
  getAllUsers,
  createUser,
  updateUser,
  deleteUser,
} from '../services/adminService';
import { sendSuccess } from '../utils/response';

export const getRoles = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const roles = await getAllRoles();
    sendSuccess(res, 'Roles retrieved successfully', roles);
  } catch (error) {
    next(error);
  }
};

export const createRoleHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const role = await createRole(req.body);
    sendSuccess(res, 'Role created successfully', role, 201);
  } catch (error) {
    next(error);
  }
};

export const updateRoleHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const role = await updateRole(req.params.id, req.body);
    sendSuccess(res, 'Role updated successfully', role);
  } catch (error) {
    next(error);
  }
};

export const deleteRoleHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await deleteRole(req.params.id);
    sendSuccess(res, 'Role deleted successfully');
  } catch (error) {
    next(error);
  }
};

export const getPermissions = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await getAllPermissions();
    sendSuccess(res, 'Permissions retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

export const getUsersHandler = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const users = await getAllUsers();
    sendSuccess(res, 'User accounts retrieved successfully', users);
  } catch (error) {
    next(error);
  }
};

export const createUserHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await createUser(req.body);
    sendSuccess(res, 'User login account created successfully', user, 201);
  } catch (error) {
    next(error);
  }
};

export const updateUserHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await updateUser(req.params.id, req.body, req.user?.id);
    sendSuccess(res, 'User account updated successfully', user);
  } catch (error) {
    next(error);
  }
};

export const deleteUserHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await deleteUser(req.params.id, req.user?.id);
    sendSuccess(res, 'User account deleted successfully');
  } catch (error) {
    next(error);
  }
};
