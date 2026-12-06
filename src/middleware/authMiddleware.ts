import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwt';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';

export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    let token: string | undefined;

    // 1. Check HttpOnly cookie
    if (req.cookies && req.cookies.access_token) {
      token = req.cookies.access_token;
    }

    // 2. Fallback to Authorization Header (Bearer token)
    if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      throw new AppError('Authentication required. No token provided.', 401);
    }

    // Verify token
    const decoded = verifyToken(token);

    // Fetch user with role and permissions
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new AppError('User belonging to this token no longer exists.', 401);
    }

    if (!user.isActive) {
      throw new AppError('Your account has been deactivated. Contact an administrator.', 403);
    }

    const roleName = user.role?.name || user.roleEnum || 'Admin';
    const isSuperAdmin = roleName === 'Super Admin' || user.roleEnum === 'SUPER_ADMIN';

    const permissions = isSuperAdmin
      ? ['*']
      : user.role?.rolePermissions.map((rp) => rp.permission.key) || [];

    // Attach user to request
    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: roleName,
      roleId: user.roleId,
      isActive: user.isActive,
      permissions,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    next();
  } catch (error) {
    next(error);
  }
};

export const authorize = (...roles: string[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError('Unauthorized. Please authenticate first.', 401));
    }

    if (
      req.user.role === 'Super Admin' ||
      req.user.role === 'SUPER_ADMIN' ||
      roles.includes(req.user.role)
    ) {
      return next();
    }

    return next(
      new AppError('Forbidden. You do not have permission to access this resource.', 403)
    );
  };
};

const userHasAnyPermission = (req: Request, permissionKeys: string[]): boolean => {
  if (!req.user) return false;
  if (
    req.user.role === 'Super Admin' ||
    req.user.role === 'SUPER_ADMIN' ||
    (req.user.permissions || []).includes('*')
  ) {
    return true;
  }
  const userPerms = new Set(req.user.permissions || []);
  return permissionKeys.some((k) => userPerms.has(k));
};

export const requirePermission = (permissionKey: string) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError('Unauthorized. Please authenticate first.', 401));
    }

    if (!userHasAnyPermission(req, [permissionKey])) {
      return next(
        new AppError(
          `Forbidden. You lack the '${permissionKey}' permission required for this resource.`,
          403
        )
      );
    }

    next();
  };
};

export const requireAnyPermission = (...permissionKeys: string[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError('Unauthorized. Please authenticate first.', 401));
    }

    if (!userHasAnyPermission(req, permissionKeys)) {
      return next(
        new AppError(
          `Forbidden. You lack the required permission (${permissionKeys.join(' or ')}) for this action.`,
          403
        )
      );
    }

    next();
  };
};

type CustomerResource = 'bill' | 'requisition' | 'gate-pass';
type CustomerAction = 'view' | 'create' | 'edit' | 'delete';

export const requireCustomerTypePermission = (
  resource: CustomerResource,
  action: CustomerAction
) => {
  const corpKey = `customer.corporate.${resource}.${action}`;
  const nonCorpKey = `customer.non-corporate.${resource}.${action}`;

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        return next(new AppError('Unauthorized. Please authenticate first.', 401));
      }

      // Super Admin always allowed
      if (userHasAnyPermission(req, [])) {
        return next();
      }

      // Determine target customerType(s)
      const rawType = (
        (req.body && req.body.customerType) ||
        (req.query && req.query.customerType) ||
        ''
      )
        .toString()
        .toUpperCase();

      if (rawType === 'CORPORATE') {
        if (!userHasAnyPermission(req, [corpKey])) {
          return next(new AppError(`Forbidden. Missing '${corpKey}' permission.`, 403));
        }
        return next();
      }

      if (rawType === 'NON_CORPORATE') {
        if (!userHasAnyPermission(req, [nonCorpKey])) {
          return next(new AppError(`Forbidden. Missing '${nonCorpKey}' permission.`, 403));
        }
        return next();
      }

      // For single-record routes (/:id), inspect record's customerType from DB
      if (req.params && req.params.id) {
        let recordType: string | null = null;
        if (resource === 'bill') {
          const rec = await prisma.billVoucher.findUnique({
            where: { id: req.params.id },
            select: { customerType: true },
          });
          recordType = rec?.customerType || null;
        } else if (resource === 'requisition') {
          const rec = await prisma.requisition.findUnique({
            where: { id: req.params.id },
            select: { customerType: true },
          });
          recordType = rec?.customerType || null;
        } else if (resource === 'gate-pass') {
          const rec = await prisma.gatePass.findUnique({
            where: { id: req.params.id },
            select: { customerType: true },
          });
          recordType = rec?.customerType || null;
        }

        if (recordType === 'CORPORATE' && !userHasAnyPermission(req, [corpKey])) {
          return next(new AppError(`Forbidden. Missing '${corpKey}' permission.`, 403));
        }
        if (recordType === 'NON_CORPORATE' && !userHasAnyPermission(req, [nonCorpKey])) {
          return next(new AppError(`Forbidden. Missing '${nonCorpKey}' permission.`, 403));
        }
        if (!recordType && !userHasAnyPermission(req, [corpKey, nonCorpKey])) {
          return next(new AppError(`Forbidden. Missing '${corpKey}' or '${nonCorpKey}' permission.`, 403));
        }
        return next();
      }

      // For bulk-delete, check all target IDs
      if (action === 'delete' && req.body && Array.isArray(req.body.ids) && req.body.ids.length > 0) {
        const ids: string[] = req.body.ids;
        let types: string[] = [];
        if (resource === 'bill') {
          const recs = await prisma.billVoucher.findMany({
            where: { id: { in: ids } },
            select: { customerType: true },
          });
          types = recs.map((r) => r.customerType);
        } else if (resource === 'requisition') {
          const recs = await prisma.requisition.findMany({
            where: { id: { in: ids } },
            select: { customerType: true },
          });
          types = recs.map((r) => r.customerType);
        } else if (resource === 'gate-pass') {
          const recs = await prisma.gatePass.findMany({
            where: { id: { in: ids } },
            select: { customerType: true },
          });
          types = recs.map((r) => r.customerType);
        }

        if (types.includes('CORPORATE') && !userHasAnyPermission(req, [corpKey])) {
          return next(new AppError(`Forbidden. Missing '${corpKey}' permission.`, 403));
        }
        if (types.includes('NON_CORPORATE') && !userHasAnyPermission(req, [nonCorpKey])) {
          return next(new AppError(`Forbidden. Missing '${nonCorpKey}' permission.`, 403));
        }
        if (types.length === 0 && !userHasAnyPermission(req, [corpKey, nonCorpKey])) {
          return next(new AppError(`Forbidden. Missing delete permission.`, 403));
        }
        return next();
      }

      // Default (e.g. GET / without explicit customerType filter): require at least one
      if (!userHasAnyPermission(req, [corpKey, nonCorpKey])) {
        return next(
          new AppError(
            `Forbidden. Missing '${corpKey}' or '${nonCorpKey}' permission.`,
            403
          )
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
};
