export type CrudAction = 'view' | 'create' | 'edit' | 'delete';

export interface PermissionModuleDef {
  key: string;
  label: string;
  group: string;
  description: string;
  actions: CrudAction[];
}

export const PERMISSION_MODULES: PermissionModuleDef[] = [
  // Overview
  {
    key: 'dashboard',
    label: 'Dashboard Overview',
    group: 'Overview',
    description: 'Executive KPI summary, financial overview, and live metrics.',
    actions: ['view'],
  },

  // Management
  {
    key: 'management.income',
    label: 'Income',
    group: 'Management',
    description: 'Income ledger entries, CSV/Excel import and export.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'management.expense',
    label: 'Expense',
    group: 'Management',
    description: 'Business expense ledger entries, CSV/Excel import and export.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'management.salary',
    label: 'Salary',
    group: 'Management',
    description: 'Employee payroll & salary processing records.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'management.office-rent',
    label: 'Office Rent',
    group: 'Management',
    description: 'Office rent bills, payments, and lease ledger.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'management.ta-da',
    label: 'TA / DA',
    group: 'Management',
    description: 'Travel Allowance & Daily Allowance vouchers and Excel sheets.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'management.others',
    label: 'Others (Misc. Expenses)',
    group: 'Management',
    description: 'Miscellaneous organizational expenses and ledger entries.',
    actions: ['view', 'create', 'edit', 'delete'],
  },

  // Service
  {
    key: 'service.lab-in',
    label: 'Lab In (Stock In)',
    group: 'Service',
    description: 'Spare parts stock-in and lab inventory intake.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'service.lab-out',
    label: 'Lab Out (Stock Out)',
    group: 'Service',
    description: 'Spare parts stock-out and repair consumption tracking.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'service.services',
    label: 'Service List',
    group: 'Service',
    description: 'Standard repair services & tariff catalog.',
    actions: ['view', 'create', 'edit', 'delete'],
  },

  // Customer — Corporate
  {
    key: 'customer.corporate.bill',
    label: 'Corporate Bill',
    group: 'Customer (Corporate)',
    description: 'Corporate repair bill vouchers, print invoices, and payments.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'customer.corporate.requisition',
    label: 'Corporate Requisition',
    group: 'Customer (Corporate)',
    description: 'Corporate repair cost estimates and requisitions.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'customer.corporate.gate-pass',
    label: 'Corporate Gate Pass',
    group: 'Customer (Corporate)',
    description: 'Corporate machine receiving & return challan gate passes.',
    actions: ['view', 'create', 'edit', 'delete'],
  },

  // Customer — Non-Corporate
  {
    key: 'customer.non-corporate.bill',
    label: 'Non-Corporate Bill',
    group: 'Customer (Non-Corporate)',
    description: 'Non-corporate repair bill vouchers and invoices.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'customer.non-corporate.requisition',
    label: 'Non-Corporate Requisition',
    group: 'Customer (Non-Corporate)',
    description: 'Non-corporate repair cost estimates and requisitions.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'customer.non-corporate.gate-pass',
    label: 'Non-Corporate Gate Pass',
    group: 'Customer (Non-Corporate)',
    description: 'Non-corporate machine receiving & return gate passes.',
    actions: ['view', 'create', 'edit', 'delete'],
  },

  // HR / Employees
  {
    key: 'employee',
    label: 'Employee Management',
    group: 'Human Resources',
    description: 'Employee directory, staff profiles, and salary definitions.',
    actions: ['view', 'create', 'edit', 'delete'],
  },

  // Settings & Administration
  {
    key: 'settings.problem-templates',
    label: 'Problem Templates',
    group: 'Settings',
    description: 'Fault & problem description quick-fill templates.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'settings.roles',
    label: 'Roles & Permissions',
    group: 'Settings',
    description: 'Manage employee roles, CRUD permissions, and login accounts.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'settings.system',
    label: 'System Settings',
    group: 'Settings',
    description: 'System health, desktop installation, and platform configuration.',
    actions: ['view', 'edit'],
  },
  {
    key: 'settings.profile',
    label: 'Profile',
    group: 'Account',
    description: 'View and update own user profile.',
    actions: ['view', 'edit'],
  },
  {
    key: 'settings.change-password',
    label: 'Change Password',
    group: 'Account',
    description: 'Update own login password.',
    actions: ['view', 'edit'],
  },
];

// Structural parent permissions kept for navigation hierarchy compatibility
export const PARENT_NAVIGATION_PERMISSIONS = [
  { key: 'management.view', name: 'View Management Module', description: 'Access management domain section.' },
  { key: 'service.view', name: 'View Service Module', description: 'Access service operations section.' },
  { key: 'customer.view', name: 'View Customer Module', description: 'Access customer relationship section.' },
  { key: 'customer.corporate.view', name: 'View Corporate Customers', description: 'Access corporate customer category.' },
  { key: 'customer.non-corporate.view', name: 'View Non-Corporate Customers', description: 'Access non-corporate customer category.' },
  { key: 'settings.view', name: 'View Settings Module', description: 'Access system settings section.' },
];

const ACTION_LABELS: Record<CrudAction, string> = {
  view: 'Read / View',
  create: 'Create / Add',
  edit: 'Update / Edit',
  delete: 'Delete',
};

export interface SeedPermissionEntry {
  key: string;
  name: string;
  description: string;
}

export const getAllCanonicalPermissions = (): SeedPermissionEntry[] => {
  const entries: SeedPermissionEntry[] = [...PARENT_NAVIGATION_PERMISSIONS];

  for (const mod of PERMISSION_MODULES) {
    for (const action of mod.actions) {
      entries.push({
        key: `${mod.key}.${action}`,
        name: `${ACTION_LABELS[action]} ${mod.label}`,
        description: `Allow user to ${action} in ${mod.label}.`,
      });
    }
  }

  return entries;
};
