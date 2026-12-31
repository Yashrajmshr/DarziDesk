import { describe, expect, it } from 'vitest'
import { hasPermission } from '@/lib/roles'

describe('role permission matrix', () => {
  it('allows owner full access', () => {
    expect(hasPermission('owner', 'manage_users')).toBe(true)
    expect(hasPermission('owner', 'manage_tax_settings')).toBe(true)
    expect(hasPermission('owner', 'view_cost_prices')).toBe(true)
    expect(hasPermission('owner', 'clear_demo_data')).toBe(true)
  })

  it('blocks manager from user and tax settings', () => {
    expect(hasPermission('manager', 'manage_shop_settings')).toBe(true)
    expect(hasPermission('manager', 'view_cost_prices')).toBe(true)
    expect(hasPermission('manager', 'manage_users')).toBe(false)
    expect(hasPermission('manager', 'manage_tax_settings')).toBe(false)
    expect(hasPermission('manager', 'clear_demo_data')).toBe(false)
  })

  it('blocks sales from cost prices, profit, tax, users, and backups', () => {
    expect(hasPermission('sales', 'manage_billing')).toBe(true)
    expect(hasPermission('sales', 'manage_customers')).toBe(true)
    expect(hasPermission('sales', 'manage_orders')).toBe(true)
    expect(hasPermission('sales', 'view_cost_prices')).toBe(false)
    expect(hasPermission('sales', 'view_profit')).toBe(false)
    expect(hasPermission('sales', 'manage_tax_settings')).toBe(false)
    expect(hasPermission('sales', 'manage_users')).toBe(false)
    expect(hasPermission('sales', 'manage_backups')).toBe(false)
  })

  it('restricts staff to assigned jobs only', () => {
    expect(hasPermission('staff', 'view_assigned_jobs')).toBe(true)
    expect(hasPermission('staff', 'manage_billing')).toBe(false)
    expect(hasPermission('staff', 'view_cost_prices')).toBe(false)
    expect(hasPermission('staff', 'view_inventory')).toBe(false)
    expect(hasPermission('staff', 'manage_shop_settings')).toBe(false)
  })
})
