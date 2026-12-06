import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';
import { hashPassword } from '../utils/password';
import {
  PERMISSION_MODULES,
  getAllCanonicalPermissions,
  PermissionModuleDef,
} from '../config/permissions';
import { PermissionResponse } from '../types';

export interface RoleDetailResponse {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  userCount: number;
  permissions: PermissionResponse[];
  permissionKeys: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminUserResponse {
  id: string;
  name: string;
  email: string;
  roleId: string | null;
  roleName: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateRoleInput {
  name: string;
  description?: string;
  permissionKeys?: string[];
}

export interface UpdateRoleInput {
  name?: string;
  description?: string;
  isActive?: boolean;
  permissionKeys?: string[];
}

export interface CreateAdminUserInput {
  name: string;
  email: string;
  password: string;
  roleId: string;
  isActive?: boolean;
}

export interface UpdateAdminUserInput {
  name?: string;
  email?: string;
  password?: string;
  roleId?: string;
  isActive?: boolean;
}

/**
 * Ensure all canonical CRUD permissions exist in the database.
 */
const ensureCanonicalPermissionsSeeded = async (): Promise<void> => {
  const canonical = getAllCanonicalPermissions();
  const existing = await prisma.permission.findMany({ select: { key: true } });
  const existingSet = new Set(existing.map((e) => e.key));

  const missing = canonical.filter((c) => !existingSet.has(c.key));
  if (missing.length === 0) return;

  for (const p of missing) {
    await prisma.permission.upsert({
      where: { key: p.key },
      update: { name: p.name, description: p.description },
      create: { key: p.key, name: p.name, description: p.description },
    });
  }
};

/**
 * Automatically include structural parent navigation permissions when child module view permissions are granted
 * (e.g. granting `management.ta-da.view` also grants `management.view`).
 */
const expandWithParentPermissions = (keys: string[]): string[] => {
  const result = new Set(keys.map((k) => k.trim()).filter(Boolean));

  for (const key of Array.from(result)) {
    if (key.startsWith('management.')) result.add('management.view');
    if (key.startsWith('service.')) result.add('service.view');
    if (key.startsWith('customer.corporate.')) {
      result.add('customer.view');
      result.add('customer.corporate.view');
    }
    if (key.startsWith('customer.non-corporate.')) {
      result.add('customer.view');
      result.add('customer.non-corporate.view');
    }
    if (key.startsWith('settings.')) result.add('settings.view');

    // If any write action (create/edit/delete) is granted on a module, automatically ensure `.view` is granted
    const match = key.match(/^(.+)\.(create|edit|delete)$/);
    if (match) {
      result.add(`${match[1]}.view`);
    }
  }

  return Array.from(result);
};

export const getAllRoles = async (): Promise<RoleDetailResponse[]> => {
  await ensureCanonicalPermissionsSeeded();

  const roles = await prisma.role.findMany({
    include: {
      rolePermissions: {
        include: {
          permission: true,
        },
      },
      _count: {
        select: { users: true },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
  });

  return roles.map((role) => {
    const perms = role.rolePermissions.map((rp) => ({
      id: rp.permission.id,
      key: rp.permission.key,
      name: rp.permission.name,
      description: rp.permission.description,
    }));
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isActive: role.isActive,
      userCount: role._count.users,
      permissions: perms,
      permissionKeys: perms.map((p) => p.key),
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    };
  });
};

export const createRole = async (input: CreateRoleInput): Promise<RoleDetailResponse> => {
  const name = (input.name || '').trim();
  if (!name) {
    throw new AppError('Role name is required.', 400);
  }
  if (name.length > 50) {
    throw new AppError('Role name cannot exceed 50 characters.', 400);
  }

  const existing = await prisma.role.findUnique({ where: { name } });
  if (existing) {
    throw new AppError(`A role named "${name}" already exists.`, 400);
  }

  await ensureCanonicalPermissionsSeeded();

  const expandedKeys = expandWithParentPermissions(input.permissionKeys || []);
  const matchingPerms = expandedKeys.length
    ? await prisma.permission.findMany({ where: { key: { in: expandedKeys } } })
    : [];

  const created = await prisma.role.create({
    data: {
      name,
      description: input.description?.trim() || null,
      isActive: true,
      rolePermissions: {
        create: matchingPerms.map((p) => ({ permissionId: p.id })),
      },
    },
    include: {
      rolePermissions: { include: { permission: true } },
      _count: { select: { users: true } },
    },
  });

  const perms = created.rolePermissions.map((rp) => ({
    id: rp.permission.id,
    key: rp.permission.key,
    name: rp.permission.name,
    description: rp.permission.description,
  }));

  return {
    id: created.id,
    name: created.name,
    description: created.description,
    isActive: created.isActive,
    userCount: created._count.users,
    permissions: perms,
    permissionKeys: perms.map((p) => p.key),
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  };
};

export const updateRole = async (
  id: string,
  input: UpdateRoleInput
): Promise<RoleDetailResponse> => {
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) {
    throw new AppError('Role not found.', 404);
  }

  const isSuperAdminRole = role.name === 'Super Admin';
  if (isSuperAdminRole && input.name && input.name.trim() !== 'Super Admin') {
    throw new AppError('The Super Admin role name cannot be changed.', 400);
  }
  if (isSuperAdminRole && input.isActive === false) {
    throw new AppError('The Super Admin role cannot be deactivated.', 400);
  }

  const nextName = input.name !== undefined ? input.name.trim() : role.name;
  if (!nextName) {
    throw new AppError('Role name cannot be empty.', 400);
  }
  if (nextName !== role.name) {
    const duplicate = await prisma.role.findUnique({ where: { name: nextName } });
    if (duplicate) {
      throw new AppError(`A role named "${nextName}" already exists.`, 400);
    }
  }

  await ensureCanonicalPermissionsSeeded();

  const updated = await prisma.$transaction(async (tx) => {
    if (input.permissionKeys !== undefined && !isSuperAdminRole) {
      const expandedKeys = expandWithParentPermissions(input.permissionKeys);
      const matchingPerms = expandedKeys.length
        ? await tx.permission.findMany({ where: { key: { in: expandedKeys } } })
        : [];

      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      if (matchingPerms.length > 0) {
        await tx.rolePermission.createMany({
          data: matchingPerms.map((p) => ({
            roleId: id,
            permissionId: p.id,
          })),
        });
      }
    }

    return tx.role.update({
      where: { id },
      data: {
        name: nextName,
        description:
          input.description !== undefined ? input.description.trim() || null : role.description,
        isActive: input.isActive !== undefined ? input.isActive : role.isActive,
      },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
    });
  });

  const perms = updated.rolePermissions.map((rp) => ({
    id: rp.permission.id,
    key: rp.permission.key,
    name: rp.permission.name,
    description: rp.permission.description,
  }));

  return {
    id: updated.id,
    name: updated.name,
    description: updated.description,
    isActive: updated.isActive,
    userCount: updated._count.users,
    permissions: perms,
    permissionKeys: perms.map((p) => p.key),
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
};

export const deleteRole = async (id: string): Promise<void> => {
  const role = await prisma.role.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  });

  if (!role) {
    throw new AppError('Role not found.', 404);
  }
  if (role.name === 'Super Admin') {
    throw new AppError('The Super Admin role cannot be deleted.', 400);
  }
  if (role._count.users > 0) {
    throw new AppError(
      `Cannot delete role "${role.name}" while ${role._count.users} user(s) are assigned to it. Reassign those users first.`,
      400
    );
  }

  await prisma.role.delete({ where: { id } });
};

export const getAllPermissions = async (): Promise<{
  permissions: PermissionResponse[];
  modules: PermissionModuleDef[];
}> => {
  await ensureCanonicalPermissionsSeeded();

  const permissions = await prisma.permission.findMany({
    orderBy: { key: 'asc' },
  });

  return {
    permissions: permissions.map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      description: p.description,
    })),
    modules: PERMISSION_MODULES,
  };
};

// ==========================================
// USER / EMPLOYEE LOGIN ACCOUNT MANAGEMENT
// ==========================================

export const getAllUsers = async (): Promise<AdminUserResponse[]> => {
  const users = await prisma.user.findMany({
    include: {
      role: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  return users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    roleId: u.roleId,
    roleName: u.role?.name || u.roleEnum || 'Employee',
    isActive: u.isActive,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  }));
};

export const createUser = async (input: CreateAdminUserInput): Promise<AdminUserResponse> => {
  const name = (input.name || '').trim();
  const email = (input.email || '').trim().toLowerCase();
  const password = input.password || '';

  if (!name) throw new AppError('User name is required.', 400);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError('A valid email address is required.', 400);
  }
  if (password.length < 6) {
    throw new AppError('Password must be at least 6 characters long.', 400);
  }
  if (!input.roleId) {
    throw new AppError('Please assign a role to this user.', 400);
  }

  const [existingEmail, role] = await Promise.all([
    prisma.user.findUnique({ where: { email } }),
    prisma.role.findUnique({ where: { id: input.roleId } }),
  ]);

  if (existingEmail) {
    throw new AppError(`An account with email "${email}" already exists.`, 400);
  }
  if (!role) {
    throw new AppError('Selected role not found.', 404);
  }

  const hashedPassword = await hashPassword(password);
  const roleEnumValue =
    role.name === 'Super Admin'
      ? 'SUPER_ADMIN'
      : role.name === 'Admin'
      ? 'ADMIN'
      : role.name === 'Manager'
      ? 'MANAGER'
      : 'EMPLOYEE';

  const created = await prisma.user.create({
    data: {
      name,
      email,
      password: hashedPassword,
      roleId: role.id,
      roleEnum: roleEnumValue,
      isActive: input.isActive !== undefined ? input.isActive : true,
    },
    include: { role: true },
  });

  return {
    id: created.id,
    name: created.name,
    email: created.email,
    roleId: created.roleId,
    roleName: created.role?.name || role.name,
    isActive: created.isActive,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  };
};

export const updateUser = async (
  id: string,
  input: UpdateAdminUserInput,
  currentUserId?: string
): Promise<AdminUserResponse> => {
  const existing = await prisma.user.findUnique({
    where: { id },
    include: { role: true },
  });
  if (!existing) {
    throw new AppError('User account not found.', 404);
  }

  if (currentUserId && id === currentUserId && input.isActive === false) {
    throw new AppError('You cannot deactivate your own active account.', 400);
  }

  const nextEmail = input.email !== undefined ? input.email.trim().toLowerCase() : existing.email;
  if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    throw new AppError('A valid email address is required.', 400);
  }
  if (nextEmail !== existing.email) {
    const dup = await prisma.user.findUnique({ where: { email: nextEmail } });
    if (dup) {
      throw new AppError(`An account with email "${nextEmail}" already exists.`, 400);
    }
  }

  let nextRoleId = existing.roleId;
  let nextRoleEnum = existing.roleEnum;

  if (input.roleId !== undefined && input.roleId !== existing.roleId) {
    const role = await prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) {
      throw new AppError('Selected role not found.', 404);
    }
    if (currentUserId && id === currentUserId && existing.role?.name === 'Super Admin' && role.name !== 'Super Admin') {
      throw new AppError('You cannot remove your own Super Admin role.', 400);
    }
    nextRoleId = role.id;
    nextRoleEnum =
      role.name === 'Super Admin'
        ? 'SUPER_ADMIN'
        : role.name === 'Admin'
        ? 'ADMIN'
        : role.name === 'Manager'
        ? 'MANAGER'
        : 'EMPLOYEE';
  }

  let nextPassword = existing.password;
  if (input.password && input.password.trim().length > 0) {
    if (input.password.length < 6) {
      throw new AppError('New password must be at least 6 characters long.', 400);
    }
    nextPassword = await hashPassword(input.password);
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      name: input.name !== undefined ? input.name.trim() : existing.name,
      email: nextEmail,
      password: nextPassword,
      roleId: nextRoleId,
      roleEnum: nextRoleEnum,
      isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
    },
    include: { role: true },
  });

  return {
    id: updated.id,
    name: updated.name,
    email: updated.email,
    roleId: updated.roleId,
    roleName: updated.role?.name || updated.roleEnum || 'Employee',
    isActive: updated.isActive,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
};

export const deleteUser = async (id: string, currentUserId?: string): Promise<void> => {
  if (currentUserId && id === currentUserId) {
    throw new AppError('You cannot delete your own account.', 400);
  }

  const existing = await prisma.user.findUnique({
    where: { id },
    include: { role: true },
  });
  if (!existing) {
    throw new AppError('User account not found.', 404);
  }

  if (existing.role?.name === 'Super Admin' || existing.roleEnum === 'SUPER_ADMIN') {
    const superAdminCount = await prisma.user.count({
      where: {
        OR: [{ roleEnum: 'SUPER_ADMIN' }, { role: { name: 'Super Admin' } }],
      },
    });
    if (superAdminCount <= 1) {
      throw new AppError('Cannot delete the last Super Admin account.', 400);
    }
  }

  await prisma.user.delete({ where: { id } });
};
