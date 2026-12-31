import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  ArrowRightLeft,
  BarChart3,
  Barcode,
  CalendarCheck,
  ChevronDown,
  ClipboardCheck,
  DatabaseBackup,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquareHeart,
  Moon,
  Package,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  Receipt,
  ReceiptIndianRupee,
  Ruler,
  Scissors,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  Users,
  Workflow,
  X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useLocationContext } from '@/contexts/LocationContext'
import { useSettings } from '@/contexts/SettingsContext'
import { useTheme } from '@/contexts/ThemeContext'
import { getRoleBadgeClass, hasPermission, ROLE_LABELS, type Permission } from '@/lib/roles'
import { cn, getInitials } from '@/lib/utils'
import { BrandMark } from '@/components/common/BrandMark'
import { ThemeSwitcher } from '@/components/common/ThemeSwitcher'
import { PageBackdrop } from '@/components/common/PageBackdrop'
import { HelpDrawer } from '@/components/common/HelpDrawer'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface NavItem {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  permission?: Permission
}

interface NavGroup {
  label: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Counter',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'view_dashboard' },
      { to: '/intake', label: 'Quick Intake', icon: Ruler, permission: 'quick_intake' },
      { to: '/billing', label: 'POS & Billing', icon: ShoppingBag, permission: 'manage_billing' },
      { to: '/invoices', label: 'Invoices & Dues', icon: ReceiptIndianRupee, permission: 'manage_billing' },
    ],
  },
  {
    label: 'Workshop',
    items: [
      { to: '/orders', label: 'Service Orders', icon: Scissors, permission: 'manage_orders' },
      { to: '/my-jobs', label: 'My Jobs', icon: Workflow, permission: 'view_assigned_jobs' },
      { to: '/orders/vendors', label: 'Outside Vendors', icon: Truck, permission: 'manage_orders' },
      { to: '/customers', label: 'Customers', icon: Users, permission: 'manage_customers' },
      { to: '/operations/customer-fabric', label: 'Customer Fabric', icon: Scissors, permission: 'manage_customers' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/operations/cash-closing', label: 'Cash Closing', icon: Lock, permission: 'manage_billing' },
      { to: '/operations/expenses', label: 'Expenses', icon: Receipt, permission: 'view_reports' },
      { to: '/operations/attendance', label: 'Attendance', icon: CalendarCheck },
      { to: '/operations/delivery', label: 'Pickup & Delivery', icon: Truck, permission: 'manage_orders' },
      { to: '/operations/piece-rates', label: 'Piece Rates', icon: ReceiptIndianRupee, permission: 'view_reports' },
      { to: '/operations/feedback', label: 'Feedback', icon: MessageSquareHeart, permission: 'view_reports' },
    ],
  },
  {
    label: 'Stock & Supply',
    items: [
      { to: '/inventory', label: 'Inventory', icon: Package, permission: 'view_inventory' },
      { to: '/inventory/ledger', label: 'Stock Ledger', icon: History, permission: 'manage_inventory' },
      { to: '/inventory/suppliers', label: 'Suppliers', icon: Truck, permission: 'manage_inventory' },
      { to: '/inventory/purchase-orders', label: 'Purchase Orders', icon: ShoppingCart, permission: 'manage_inventory' },
      { to: '/inventory/grn', label: 'Goods Received', icon: PackageCheck, permission: 'manage_inventory' },
      { to: '/inventory/stock-counts', label: 'Stock Count', icon: ClipboardCheck, permission: 'manage_inventory' },
      { to: '/inventory/transfers', label: 'Stock Transfers', icon: ArrowRightLeft, permission: 'manage_inventory' },
      { to: '/inventory/labels', label: 'Barcode Labels', icon: Barcode, permission: 'view_inventory' },
    ],
  },
  {
    label: 'Insights & Admin',
    items: [
      { to: '/reports', label: 'Reports', icon: BarChart3, permission: 'view_reports' },
      { to: '/settings', label: 'Shop Settings', icon: Settings },
      { to: '/settings/backups', label: 'Backups & Data', icon: DatabaseBackup, permission: 'manage_backups' },
    ],
  },
]

export function AppLayout() {
  const { profile, signOut } = useAuth()
  const { locations, activeLocation, activeLocationId, setActiveLocationId } = useLocationContext()
  const { appName, shopName, unit, toggleUnit, settings } = useSettings()
  const { theme, toggleTheme, activePalette } = useTheme()
  const navigate = useNavigate()

  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const layout = activePalette.layoutStyle // 'sidebar' | 'floating' | 'topbar'
  const isFloating = layout === 'floating'
  const isTopBar = layout === 'topbar'

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.permission || hasPermission(profile?.role, item.permission),
    ),
  })).filter((group) => group.items.length > 0)

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchQuery.trim()
    if (!q) return
    if (/^(TAG|ORD)/i.test(q) && hasPermission(profile?.role, 'manage_orders')) {
      navigate(`/orders?q=${encodeURIComponent(q)}`)
    } else if (/^[0-9+\-\s]{5,}$/.test(q) && hasPermission(profile?.role, 'manage_customers')) {
      navigate(`/customers?q=${encodeURIComponent(q)}`)
    } else if (hasPermission(profile?.role, 'view_inventory')) {
      navigate(`/inventory?q=${encodeURIComponent(q)}`)
    } else {
      navigate('/my-jobs')
    }
  }

  const handleSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  const brandHeader = (compact = false, onNav?: () => void) => (
    <Link to="/dashboard" className="flex items-center gap-3 overflow-hidden" onClick={onNav}>
      {settings?.logo_url ? (
        <img
          src={settings.logo_url}
          alt={shopName}
          className="h-9 w-9 shrink-0 rounded-[11px] object-cover border border-border shadow-xs"
        />
      ) : (
        <BrandMark />
      )}
      {!compact && (
        <div className="min-w-0">
          <div
            className="truncate text-[17px] font-semibold tracking-tight leading-none"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {appName}
          </div>
          <div className="mt-1 truncate text-[11px] font-medium text-muted-foreground">
            {shopName}
          </div>
        </div>
      )}
    </Link>
  )

  const sidebarContent = (isMobile = false) => (
    <div
      className={cn(
        'atelier-chrome-glass flex h-full flex-col text-sidebar-foreground',
        isFloating && !isMobile && 'rounded-2xl border border-border/80 shadow-xl',
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          'flex h-16 items-center border-b border-sidebar-border/80 px-4',
          collapsed && !isMobile ? 'justify-center px-2' : 'justify-between',
        )}
      >
        {brandHeader(collapsed && !isMobile, () => isMobile && setMobileOpen(false))}
        {isMobile ? (
          <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X className="h-5 w-5" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className={cn('hidden lg:inline-flex h-8 w-8 text-muted-foreground', collapsed && 'hidden')}
            onClick={() => setCollapsed(true)}
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {visibleGroups.map((group, gi) => (
          <div key={group.label} className={cn(gi > 0 && collapsed && !isMobile && 'border-t border-sidebar-border pt-3')}>
            {(!collapsed || isMobile) && (
              <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/80">
                {group.label}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/dashboard' || item.to === '/settings' || item.to === '/inventory' || item.to === '/orders'}
                    onClick={() => isMobile && setMobileOpen(false)}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-all duration-150',
                        collapsed && !isMobile && 'justify-center px-2',
                        isActive
                          ? 'bg-accent text-accent-foreground shadow-[inset_0_0_0_1px_rgba(11,93,86,0.12)]'
                          : 'text-muted-foreground hover:bg-muted/75 hover:text-foreground',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (!collapsed || isMobile) && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--brass)]"
                          />
                        )}
                        <Icon
                          className={cn(
                            'h-[17px] w-[17px] shrink-0 transition-colors',
                            isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                          )}
                        />
                        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                      </>
                    )}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Expand button when collapsed */}
      {collapsed && !isMobile && (
        <div className="hidden border-t border-sidebar-border p-2 lg:flex lg:justify-center">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* User Footer */}
      {profile && (
        <div className={cn('border-t border-sidebar-border/80 bg-muted/20 p-3', isFloating && !isMobile && 'rounded-b-2xl')}>
          <div className={cn('flex items-center gap-2.5', collapsed && !isMobile && 'justify-center')}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--brass)]/40 bg-primary/10 text-xs font-bold text-primary">
              {getInitials(profile.full_name)}
            </div>
            {(!collapsed || isMobile) && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold leading-tight">{profile.full_name}</div>
                <div className="mt-1">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                      getRoleBadgeClass(profile.role),
                    )}
                  >
                    {ROLE_LABELS[profile.role]}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )

  const headerControls = (
    <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
      {/* Showroom / Workshop Switcher */}
      {locations.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 max-w-[175px] gap-1.5 rounded-full border-border bg-card/90 px-3 text-xs font-semibold hover:border-primary/40"
              title="Switch active showroom or workshop"
            >
              <Store className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate">
                {activeLocationId === 'all' ? 'All Showrooms' : activeLocation?.name ?? 'Showroom'}
              </span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Active Showroom
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {profile?.role === 'owner' && (
              <DropdownMenuItem
                onClick={() => setActiveLocationId('all')}
                className={cn(activeLocationId === 'all' && 'bg-accent font-semibold text-primary')}
              >
                All Showrooms (Combined)
              </DropdownMenuItem>
            )}
            {locations.map((loc) => (
              <DropdownMenuItem
                key={loc.id}
                onClick={() => setActiveLocationId(loc.id)}
                className={cn('justify-between', activeLocationId === loc.id && 'bg-accent font-semibold text-primary')}
              >
                <span className="truncate">{loc.name}</span>
                <span className="font-mono text-[10px] opacity-70">{loc.code}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* Segmented Inches / CM Toggle */}
      <button
        type="button"
        onClick={toggleUnit}
        aria-label={`Switch measurement unit (current: ${unit})`}
        title="Toggle measurement unit between inches and centimetres"
        className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-muted/65 p-1 text-xs font-semibold transition-colors hover:border-primary/40 cursor-pointer"
      >
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 transition-all',
            unit === 'in' ? 'bg-card text-primary shadow-xs' : 'text-muted-foreground',
          )}
        >
          in
        </span>
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 transition-all',
            unit === 'cm' ? 'bg-card text-primary shadow-xs' : 'text-muted-foreground',
          )}
        >
          cm
        </span>
      </button>

      {/* Theme Palette, Font & Layout Switcher */}
      <ThemeSwitcher />

      {/* QR Tag Scanner */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="rounded-full text-muted-foreground hover:text-foreground"
        onClick={() => navigate('/scan')}
        aria-label="Scan garment QR tag"
        title="Scan Garment QR / Tag"
      >
        <QrCode className="h-[18px] w-[18px]" />
      </Button>

      {/* In-App Help & Shortcuts */}
      <HelpDrawer />

      {/* Light / Dark Quick Toggle */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="rounded-full text-muted-foreground hover:text-foreground"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
      >
        {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
      </Button>

      {/* User Menu */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="h-9.5 gap-2 rounded-full border border-transparent pl-1.5 pr-3 hover:border-border hover:bg-muted/60"
            aria-label="User menu"
          >
            <div className="flex h-7.5 w-7.5 items-center justify-center rounded-full border border-[var(--brass)]/40 bg-primary/12 text-[11px] font-bold text-primary">
              {getInitials(profile?.full_name || 'U')}
            </div>
            <span className="hidden sm:inline max-w-[130px] truncate text-[13px] font-semibold">
              {profile?.full_name ?? 'Account'}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="space-y-1">
            <div className="text-sm font-semibold text-foreground">{profile?.full_name}</div>
            <div className="text-xs font-normal text-muted-foreground truncate">{profile?.email}</div>
            {profile && (
              <Badge variant="outline" className={cn('mt-1', getRoleBadgeClass(profile.role))}>
                {ROLE_LABELS[profile.role]}
              </Badge>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => navigate('/settings')}>
            <Settings className="h-4 w-4" /> Shop Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate('/settings?tab=appearance')}>
            <LayoutDashboard className="h-4 w-4" /> Change Theme &amp; Layout
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleSignOut} className="text-destructive focus:text-destructive">
            <LogOut className="h-4 w-4" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )

  return (
    <div className={cn('relative flex min-h-screen text-foreground', isFloating && 'lg:gap-4 lg:p-4')}>
      {/* Page-relatable bespoke vector & glow backdrop (hidden on print) */}
      <PageBackdrop />

      {/* Desktop Sidebar (Sidebar & Floating Glass themes ONLY; Top Bar themes hide it!) */}
      {!isTopBar && (
        <aside
          className={cn(
            'no-print relative z-20 hidden lg:flex lg:shrink-0 lg:flex-col transition-[width] duration-200',
            !isFloating && 'border-r border-sidebar-border',
            collapsed ? 'lg:w-[74px]' : 'lg:w-[260px]',
          )}
        >
          <div className={cn('sticky', isFloating ? 'top-4 h-[calc(100vh-2rem)]' : 'top-0 h-screen')}>
            {sidebarContent(false)}
          </div>
        </aside>
      )}

      {/* Mobile Drawer (all layouts) */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-sidebar-border shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Header Bar — adapts dramatically across Sidebar / Floating / Top Bar */}
        <header
          className={cn(
            'app-header atelier-chrome-glass no-print sticky z-30 flex items-center gap-3 px-4 sm:px-6 transition-all',
            isFloating
              ? 'top-4 h-16 rounded-2xl border border-border/80 shadow-lg'
              : 'top-0 h-16 border-b border-border/80',
          )}
        >
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Top Bar Command Navigation (ONLY when theme layoutStyle === 'topbar') */}
          {isTopBar && (
            <div className="flex items-center gap-4">
              <div className="hidden lg:block">{brandHeader(false)}</div>
              <nav className="hidden lg:flex items-center gap-1 border-l border-border/70 pl-4" aria-label="Top navigation">
                {visibleGroups.map((group) => (
                  <DropdownMenu key={group.label}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-9 gap-1 rounded-full px-3 text-[13px] font-semibold">
                        {group.label}
                        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-52 rounded-xl p-1.5">
                      {group.items.map((item) => {
                        const Icon = item.icon
                        return (
                          <DropdownMenuItem
                            key={item.to}
                            onClick={() => navigate(item.to)}
                            className="gap-2.5 rounded-lg py-2 text-[13px] font-medium"
                          >
                            <Icon className="h-4 w-4 text-primary" />
                            <span>{item.label}</span>
                          </DropdownMenuItem>
                        )
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ))}
              </nav>
            </div>
          )}

          {/* Global Search */}
          <form onSubmit={handleSearchSubmit} className={cn('relative flex-1', isTopBar ? 'max-w-xs xl:max-w-sm' : 'max-w-md')}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search phone, tag, order, SKU..."
              aria-label="Global search"
              className="h-9.5 rounded-full border-border/90 bg-background/80 pl-9 pr-12 text-[13px] shadow-none"
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
              ↵
            </span>
          </form>

          {headerControls}
        </header>

        {/* Page Content */}
        <main
          className={cn(
            'atelier-fade-in mx-auto w-full flex-1',
            isTopBar
              ? 'max-w-[1440px] p-4 sm:p-6 lg:px-10 lg:py-8'
              : isFloating
                ? 'max-w-[1360px] py-5 sm:py-6 px-0 lg:px-2'
                : 'max-w-[1360px] p-4 sm:p-6 lg:p-8',
          )}
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
