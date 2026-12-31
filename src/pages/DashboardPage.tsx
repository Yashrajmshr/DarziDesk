import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  IndianRupee,
  PackageOpen,
  Plus,
  Ruler,
  Scissors,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { useTheme } from '@/contexts/ThemeContext'
import { hasPermission, ROLE_LABELS } from '@/lib/roles'
import { formatDateDDMMYYYY, todayISO } from '@/lib/dates'
import { formatPaise } from '@/lib/money'
import { isLowStock } from '@/lib/stockHelpers'
import { useEnrichedJobs } from '@/hooks/useOrders'
import { useEnrichedVariants } from '@/hooks/useInventory'
import type { Invoice, InvoiceBalance, Payment } from '@/lib/billingTypes'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ErrorState, LoadingState } from '@/components/common/StateViews'

interface KpiCardProps {
  label: string
  value: string | number
  subtext?: string
  linkTo?: string
  linkLabel?: string
  icon: React.ComponentType<{ className?: string }>
  tone?: 'primary' | 'success' | 'warning' | 'danger'
  centered?: boolean
}

function KpiCard({
  label,
  value,
  subtext,
  linkTo,
  linkLabel,
  icon: Icon,
  tone = 'primary',
  centered = false,
}: KpiCardProps) {
  const toneStyles = {
    primary: {
      bar: 'bg-primary',
      well: 'bg-accent text-primary',
      value: 'text-foreground',
    },
    success: {
      bar: 'bg-emerald-600 dark:bg-emerald-400',
      well: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
      value: 'text-emerald-800 dark:text-emerald-300',
    },
    warning: {
      bar: 'bg-[var(--brass)]',
      well: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
      value: 'text-amber-900 dark:text-amber-300',
    },
    danger: {
      bar: 'bg-destructive',
      well: 'bg-red-50 text-destructive dark:bg-red-950/60 dark:text-red-300',
      value: 'text-destructive',
    },
  }[tone]

  if (centered) {
    return (
      <Card className="relative flex flex-col items-center justify-center overflow-hidden p-6 text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40">
        <div className={cn('mb-3 flex h-11 w-11 items-center justify-center rounded-full', toneStyles.well)}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </div>
        <div className="my-2 h-[1px] w-8 bg-[var(--brass)]/60" aria-hidden="true" />
        <div className={cn('tabular-nums text-[30px] font-bold leading-none tracking-tight font-theme-display', toneStyles.value)}>
          {value}
        </div>
        {linkTo && linkLabel ? (
          <Link to={linkTo} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
            {linkLabel} <ArrowRight className="h-3 w-3" />
          </Link>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">{subtext}</p>
        )}
      </Card>
    )
  }

  return (
    <Card className="relative overflow-hidden transition-all duration-150 hover:border-primary/35">
      <div className={cn('absolute inset-x-0 top-0 h-[3px]', toneStyles.bar)} aria-hidden="true" />
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2 pt-5">
        <CardTitle className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          {label}
        </CardTitle>
        <div className={cn('flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg', toneStyles.well)}>
          <Icon className="h-4 w-4" />
        </div>
      </CardHeader>
      <CardContent className="pb-5">
        <div className={cn('tabular-nums text-[28px] font-bold leading-none tracking-tight', toneStyles.value)}>
          {value}
        </div>
        {linkTo && linkLabel ? (
          <Link
            to={linkTo}
            className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            {linkLabel} <ArrowRight className="h-3 w-3" />
          </Link>
        ) : (
          <p className="mt-2.5 text-xs text-muted-foreground">{subtext}</p>
        )}
      </CardContent>
    </Card>
  )
}

export function DashboardPage() {
  const { profile } = useAuth()
  const { shopName, unit, isLoading: settingsLoading, error: settingsError, refetchSettings } = useSettings()
  const { activePalette } = useTheme()

  const canBill = hasPermission(profile?.role, 'manage_billing')
  const canOrders = hasPermission(profile?.role, 'manage_orders')
  const canIntake = hasPermission(profile?.role, 'quick_intake')
  const canInventory = hasPermission(profile?.role, 'view_inventory')
  const canReports = hasPermission(profile?.role, 'view_reports')

  const today = todayISO()
  const layout = activePalette.layoutStyle // 'sidebar' | 'floating' | 'topbar'

  const jobsQuery = useEnrichedJobs()
  const variantsQuery = useEnrichedVariants()

  const invoicesQuery = useQuery({
    queryKey: ['invoices_dashboard'],
    enabled: canBill,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('*')
        .eq('doc_type', 'tax_invoice')
        .eq('invoice_date', today)
        .neq('status', 'cancelled')
      if (error) throw error
      return data as Invoice[]
    },
  })

  const paymentsQuery = useQuery({
    queryKey: ['payments_today', today],
    enabled: canBill,
    queryFn: async () => {
      const startIso = `${today}T00:00:00+05:30`
      const endIso = `${today}T23:59:59+05:30`
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('confirmed', true)
        .gte('paid_at', startIso)
        .lte('paid_at', endIso)
      if (error) throw error
      return data as Payment[]
    },
  })

  const balancesQuery = useQuery({
    queryKey: ['invoice_balances'],
    enabled: canBill,
    queryFn: async () => {
      const { data, error } = await supabase.from('invoice_balances_v').select('*')
      if (error) throw error
      return data as InvoiceBalance[]
    },
  })

  if (settingsLoading) return <LoadingState rows={4} label="Loading dashboard..." />
  if (settingsError) return <ErrorState message={settingsError} onRetry={refetchSettings} />

  const jobs = jobsQuery.data ?? []
  const dueTodayJobs = jobs.filter((j) => !j.is_terminal && j.special_state !== 'cancelled' && j.due_date === today)
  const overdueJobs = jobs.filter((j) => j.is_overdue)
  const trialsTodayJobs = jobs.filter((j) => !j.is_terminal && j.special_state !== 'cancelled' && j.trial_date === today)
  const lowStockItems = (variantsQuery.data ?? []).filter((v) => isLowStock(v.on_hand_qty, v.reorder_level))

  const salesTodayPaise = (invoicesQuery.data ?? []).reduce((a, i) => a + Number(i.total_paise), 0)
  const collectionsTodayPaise = (paymentsQuery.data ?? []).reduce(
    (a, p) => a + (p.direction === 'in' ? Number(p.amount_paise) : -Number(p.amount_paise)),
    0,
  )
  const pendingDuesPaise = (balancesQuery.data ?? []).reduce((a, b) => a + Number(b.balance_paise), 0)

  const actionButtons = (variantInverse = false) => (
    <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
      {canBill && (
        <Button asChild className={variantInverse ? 'bg-white text-slate-900 hover:bg-white/90' : undefined}>
          <Link to="/billing">
            <ShoppingBag className="h-4 w-4" /> New Bill
          </Link>
        </Button>
      )}
      {canIntake && (
        <Button
          asChild
          variant={variantInverse ? 'outline' : canBill ? 'outline' : 'default'}
          className={variantInverse ? 'border-white/30 bg-white/10 text-white hover:bg-white/20' : undefined}
        >
          <Link to="/intake">
            <Ruler className="h-4 w-4" /> Quick Intake
          </Link>
        </Button>
      )}
      {canOrders && (
        <Button
          asChild
          variant="outline"
          className={variantInverse ? 'border-white/30 bg-white/10 text-white hover:bg-white/20' : undefined}
        >
          <Link to="/orders/new">
            <Plus className="h-4 w-4" /> New Order
          </Link>
        </Button>
      )}
      {canReports && (
        <Button
          asChild
          variant="outline"
          className={variantInverse ? 'border-white/30 bg-white/10 text-white hover:bg-white/20' : undefined}
        >
          <Link to="/reports">
            <TrendingUp className="h-4 w-4" /> Reports
          </Link>
        </Button>
      )}
    </div>
  )

  const urgentPanel = (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 bg-muted/20 py-4">
        <div>
          <CardTitle>Urgent &amp; Overdue Jobs</CardTitle>
          <CardDescription>Prioritised garments needing attention today</CardDescription>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link to={canOrders ? '/orders' : '/my-jobs'}>
            Open board <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {overdueJobs.length === 0 && dueTodayJobs.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            All caught up — nothing overdue or due today.
          </div>
        ) : (
          <div className="divide-y divide-border/70 text-sm">
            {[...overdueJobs, ...dueTodayJobs].slice(0, 6).map((j) => (
              <Link
                key={j.id}
                to={`/orders/jobs/${j.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-muted/40 sm:px-6"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 truncate font-semibold">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                      {j.tag_number}
                    </span>
                    <span className="truncate">{j.garment_name}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {j.customer_name} · {j.stage_name}
                  </div>
                </div>
                <Badge variant={j.is_overdue ? 'destructive' : 'warning'} className="shrink-0">
                  {j.is_overdue ? `Overdue · ${formatDateDDMMYYYY(j.due_date)}` : 'Due Today'}
                </Badge>
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )

  const lowStockPanel = canInventory ? (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 bg-muted/20 py-4">
        <div>
          <CardTitle>Low Stock Watchlist</CardTitle>
          <CardDescription>Items at or below reorder threshold</CardDescription>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/inventory">
            Inventory <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {lowStockItems.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            All tracked items are comfortably stocked.
          </div>
        ) : (
          <div className="divide-y divide-border/70 text-sm">
            {lowStockItems.slice(0, 6).map((v) => (
              <Link
                key={v.id}
                to={`/inventory/products/${v.product_id}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-muted/40 sm:px-6"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">{v.product_name}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">{v.sku}</div>
                </div>
                <Badge variant="destructive" className="tabular-nums shrink-0">
                  {v.on_hand_qty} / {v.reorder_level} {v.unit}
                </Badge>
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  ) : null

  const kpiCards = (centered = false) => (
    <>
      {canBill && (
        <>
          <KpiCard
            centered={centered}
            label="Sales Today"
            value={formatPaise(salesTodayPaise)}
            subtext={`${(invoicesQuery.data ?? []).length} GST invoice(s) raised`}
            icon={IndianRupee}
            tone="primary"
          />
          <KpiCard
            centered={centered}
            label="Collections Today"
            value={formatPaise(collectionsTodayPaise)}
            subtext="Cash, UPI, card & advances"
            icon={Wallet}
            tone="success"
          />
          <KpiCard
            centered={centered}
            label="Pending Dues"
            value={formatPaise(pendingDuesPaise)}
            linkTo="/invoices"
            linkLabel="Collect balances"
            icon={IndianRupee}
            tone="warning"
          />
        </>
      )}
      <KpiCard
        centered={centered}
        label="Overdue Jobs"
        value={overdueJobs.length}
        linkTo={canOrders ? '/orders' : '/my-jobs'}
        linkLabel="Inspect queue"
        icon={AlertTriangle}
        tone={overdueJobs.length > 0 ? 'danger' : 'primary'}
      />
      <KpiCard
        centered={centered}
        label="Due Today"
        value={dueTodayJobs.length}
        subtext="Scheduled for delivery today"
        icon={Scissors}
        tone="primary"
      />
      <KpiCard
        centered={centered}
        label="Trials Today"
        value={trialsTodayJobs.length}
        subtext="Customer fittings scheduled"
        icon={CalendarClock}
        tone="primary"
      />
      {canInventory && (
        <KpiCard
          centered={centered}
          label="Low Stock Alerts"
          value={lowStockItems.length}
          linkTo="/inventory"
          linkLabel="Review stock"
          icon={PackageOpen}
          tone={lowStockItems.length > 0 ? 'warning' : 'success'}
        />
      )}
    </>
  )

  // ===========================================================================
  // LAYOUT A: TOP BAR COMMAND CENTER (Minimal Charcoal & Aegean Cobalt)
  // Full-width hero artwork banner with integrated KPI strip + panoramic grid
  // ===========================================================================
  if (layout === 'topbar') {
    return (
      <div className="space-y-7">
        <section className="atelier-hero-bg relative overflow-hidden rounded-2xl border border-border/40 p-6 text-white shadow-xl sm:p-8 lg:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-2.5 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#f2d694] backdrop-blur-sm">
                <span>{shopName}</span>
                <span>·</span>
                <span className="font-mono">{formatDateDDMMYYYY(today)}</span>
              </div>
              <h1 className="text-3xl leading-tight text-white sm:text-4xl lg:text-[42px]">
                Atelier Command Overview
              </h1>
              <p className="text-sm text-white/75">
                {profile ? ROLE_LABELS[profile.role] : ''} workspace · {activePalette.name} · Unit: <span className="font-mono font-semibold text-white">{unit}</span>
              </p>
            </div>
            {actionButtons(true)}
          </div>

          {/* Embedded glass KPI strip inside the hero banner */}
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/15 pt-6">
            {canBill && (
              <>
                <div className="rounded-xl border border-white/15 bg-black/20 p-4 backdrop-blur-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/65">Sales Today</div>
                  <div className="mt-1 tabular-nums text-2xl font-bold text-white">{formatPaise(salesTodayPaise)}</div>
                </div>
                <div className="rounded-xl border border-white/15 bg-black/20 p-4 backdrop-blur-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/65">Collections</div>
                  <div className="mt-1 tabular-nums text-2xl font-bold text-emerald-300">{formatPaise(collectionsTodayPaise)}</div>
                </div>
              </>
            )}
            <div className="rounded-xl border border-white/15 bg-black/20 p-4 backdrop-blur-sm">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/65">Due / Overdue</div>
              <div className="mt-1 tabular-nums text-2xl font-bold text-white">
                {dueTodayJobs.length} <span className="text-sm font-medium text-red-300">/ {overdueJobs.length} late</span>
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-black/20 p-4 backdrop-blur-sm">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/65">
                {canBill ? 'Pending Dues' : 'Trials Today'}
              </div>
              <div className="mt-1 tabular-nums text-2xl font-bold text-[#f2d694]">
                {canBill ? formatPaise(pendingDuesPaise) : trialsTodayJobs.length}
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">{urgentPanel}</div>
          <div>{lowStockPanel ?? <Card className="p-6"><CardTitle>Trials Today</CardTitle><p className="mt-2 text-2xl font-bold">{trialsTodayJobs.length}</p></Card>}</div>
        </div>
      </div>
    )
  }

  // ===========================================================================
  // LAYOUT B: LUXURY FLOATING GLASS SALON (Burgundy, Saffron, Plum, Rosewood)
  // Airy centered welcome centerpiece + centered glass metric gallery
  // ===========================================================================
  if (layout === 'floating') {
    return (
      <div className="space-y-7">
        <Card className="relative overflow-hidden border-[var(--brass)]/35 px-6 py-8 text-center sm:px-10 sm:py-10">
          <div className="mx-auto max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--brass)]">
              <span>{shopName}</span>
              <span>✦</span>
              <span className="font-mono">{formatDateDDMMYYYY(today)}</span>
            </div>
            <h1 className="text-3xl leading-tight sm:text-4xl lg:text-[42px]">
              Welcome back, {profile?.full_name?.split(' ')[0] || 'Atelier'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {activePalette.name} Salon · {trialsTodayJobs.length} trial(s) &amp; {dueTodayJobs.length} delivery(ies) scheduled today · Unit <span className="font-mono font-semibold">{unit}</span>
            </p>
            <div className="flex justify-center pt-2">{actionButtons(false)}</div>
          </div>
        </Card>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{kpiCards(true)}</div>

        <div className="grid gap-6 lg:grid-cols-2">
          {urgentPanel}
          {lowStockPanel}
        </div>
      </div>
    )
  }

  // ===========================================================================
  // LAYOUT C: CLASSIC ATELIER SIDEBAR (Spruce, Indigo, Emerald, Espresso)
  // Refined editorial top bar + top-ruled KPI grid + dual watchlists
  // ===========================================================================
  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 border-b border-border/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--brass)]">
            <span>{shopName}</span>
            <span className="h-1 w-1 rounded-full bg-[var(--brass)]" aria-hidden="true" />
            <span className="font-mono">{formatDateDDMMYYYY(today)}</span>
          </div>
          <h1 className="text-[28px] leading-tight sm:text-[32px]">Today&apos;s Overview</h1>
          <p className="text-sm text-muted-foreground">
            Signed in as <span className="font-medium text-foreground">{profile ? ROLE_LABELS[profile.role] : ''}</span> · {activePalette.name} · Unit: <span className="font-mono font-semibold">{unit}</span>
          </p>
        </div>
        {actionButtons(false)}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{kpiCards(false)}</div>

      <div className="grid gap-6 lg:grid-cols-2">
        {urgentPanel}
        {lowStockPanel}
      </div>
    </div>
  )
}
