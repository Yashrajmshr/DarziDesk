import type { UserRole } from './types'

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Owner',
  manager: 'Manager',
  sales: 'Sales',
  staff: 'Tailor / Staff',
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  owner: 'Full access including users, GST tax rates, cost prices, profit & backups.',
  manager: 'All shop operations except user role and GST tax rate settings.',
  sales: 'Billing, customers, orders & measurements. No cost prices or profit.',
  staff: 'Assigned tailoring / dry-clean jobs only. No prices or billing access.',
}

export type Permission =
  | 'view_dashboard'
  | 'manage_shop_settings'
  | 'manage_tax_settings'
  | 'manage_users'
  | 'view_audit_logs'
  | 'manage_backups'
  | 'clear_demo_data'
  | 'view_cost_prices'
  | 'view_profit'
  | 'manage_inventory'
  | 'view_inventory'
  | 'manage_customers'
  | 'manage_orders'
  | 'view_assigned_jobs'
  | 'quick_intake'
  | 'manage_billing'
  | 'view_reports'

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([
    'view_dashboard',
    'manage_shop_settings',
    'manage_tax_settings',
    'manage_users',
    'view_audit_logs',
    'manage_backups',
    'clear_demo_data',
    'view_cost_prices',
    'view_profit',
    'manage_inventory',
    'view_inventory',
    'manage_customers',
    'manage_orders',
    'view_assigned_jobs',
    'quick_intake',
    'manage_billing',
    'view_reports',
  ]),
  manager: new Set<Permission>([
    'view_dashboard',
    'manage_shop_settings',
    'view_audit_logs',
    'view_cost_prices',
    'view_profit',
    'manage_inventory',
    'view_inventory',
    'manage_customers',
    'manage_orders',
    'view_assigned_jobs',
    'quick_intake',
    'manage_billing',
    'view_reports',
  ]),
  sales: new Set<Permission>([
    'view_dashboard',
    'view_inventory',
    'manage_customers',
    'manage_orders',
    'quick_intake',
    'manage_billing',
  ]),
  staff: new Set<Permission>(['view_dashboard', 'view_assigned_jobs', 'quick_intake']),
}

export function hasPermission(role: UserRole | null | undefined, permission: Permission): boolean {
  if (!role) return false
  return ROLE_PERMISSIONS[role].has(permission)
}

export function getRoleBadgeClass(role: UserRole): string {
  switch (role) {
    case 'owner':
      return 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800'
    case 'manager':
      return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
    case 'sales':
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
    case 'staff':
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
  }
}
