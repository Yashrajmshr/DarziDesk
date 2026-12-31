import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { AuthProvider } from '@/contexts/AuthContext'
import { LocationProvider } from '@/contexts/LocationContext'
import { SettingsProvider } from '@/contexts/SettingsContext'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { LoadingState } from '@/components/common/StateViews'
import { LoginPage } from '@/pages/LoginPage'

const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const BackupsPage = lazy(() => import('@/pages/BackupsPage').then((m) => ({ default: m.BackupsPage })))
const InventoryPage = lazy(() => import('@/pages/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })))
const ProductDetailPage = lazy(() => import('@/pages/inventory/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })))
const StockLedgerPage = lazy(() => import('@/pages/inventory/StockLedgerPage').then((m) => ({ default: m.StockLedgerPage })))
const SuppliersPage = lazy(() => import('@/pages/inventory/SuppliersPage').then((m) => ({ default: m.SuppliersPage })))
const PurchaseOrdersPage = lazy(() => import('@/pages/inventory/PurchaseOrdersPage').then((m) => ({ default: m.PurchaseOrdersPage })))
const GrnPage = lazy(() => import('@/pages/inventory/GrnPage').then((m) => ({ default: m.GrnPage })))
const StockCountsPage = lazy(() => import('@/pages/inventory/StockCountsPage').then((m) => ({ default: m.StockCountsPage })))
const StockTransfersPage = lazy(() => import('@/pages/inventory/StockTransfersPage').then((m) => ({ default: m.StockTransfersPage })))
const BarcodeLabelsPage = lazy(() => import('@/pages/inventory/BarcodeLabelsPage').then((m) => ({ default: m.BarcodeLabelsPage })))
const CustomersPage = lazy(() => import('@/pages/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })))
const CustomerDetailPage = lazy(() => import('@/pages/customers/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })))
const MeasurementsPage = lazy(() => import('@/pages/customers/MeasurementsPage').then((m) => ({ default: m.MeasurementsPage })))
const OrdersBoardPage = lazy(() => import('@/pages/orders/OrdersBoardPage').then((m) => ({ default: m.OrdersBoardPage })))
const NewOrderPage = lazy(() => import('@/pages/orders/NewOrderPage').then((m) => ({ default: m.NewOrderPage })))
const JobDetailPage = lazy(() => import('@/pages/orders/JobDetailPage').then((m) => ({ default: m.JobDetailPage })))
const VendorsPage = lazy(() => import('@/pages/orders/VendorsPage').then((m) => ({ default: m.VendorsPage })))
const MyJobsPage = lazy(() => import('@/pages/orders/MyJobsPage').then((m) => ({ default: m.MyJobsPage })))
const QuickIntakePage = lazy(() => import('@/pages/intake/QuickIntakePage').then((m) => ({ default: m.QuickIntakePage })))
const PosPage = lazy(() => import('@/pages/billing/PosPage').then((m) => ({ default: m.PosPage })))
const InvoicesPage = lazy(() => import('@/pages/billing/InvoicesPage').then((m) => ({ default: m.InvoicesPage })))
const ReportsPage = lazy(() => import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const ExpensesPage = lazy(() => import('@/pages/operations/ExpensesPage').then((m) => ({ default: m.ExpensesPage })))
const CashClosingPage = lazy(() => import('@/pages/operations/CashClosingPage').then((m) => ({ default: m.CashClosingPage })))
const AttendancePage = lazy(() => import('@/pages/operations/AttendancePage').then((m) => ({ default: m.AttendancePage })))
const CustomerFabricPage = lazy(() => import('@/pages/operations/CustomerFabricPage').then((m) => ({ default: m.CustomerFabricPage })))
const FeedbackInboxPage = lazy(() => import('@/pages/operations/FeedbackInboxPage').then((m) => ({ default: m.FeedbackInboxPage })))
const PublicFeedbackPage = lazy(() => import('@/pages/operations/PublicFeedbackPage').then((m) => ({ default: m.PublicFeedbackPage })))
const PublicTrackingPage = lazy(() => import('@/pages/orders/PublicTrackingPage').then((m) => ({ default: m.PublicTrackingPage })))
const QrScanPage = lazy(() => import('@/pages/orders/QrScanPage').then((m) => ({ default: m.QrScanPage })))
const SetupWizardPage = lazy(() => import('@/pages/SetupWizardPage').then((m) => ({ default: m.SetupWizardPage })))
const DeliverySchedulePage = lazy(() => import('@/pages/operations/DeliverySchedulePage'))
const PieceRatePage = lazy(() => import('@/pages/operations/PieceRatePage'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function PageLoader() {
  return <LoadingState rows={5} label="Loading screen..." />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <LocationProvider>
            <SettingsProvider>
            <BrowserRouter>
              <ErrorBoundary>
                <Suspense fallback={<div className="mx-auto max-w-5xl p-8"><PageLoader /></div>}>
                  <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/f/:token" element={<PublicFeedbackPage />} />
                    <Route path="/track/:token" element={<PublicTrackingPage />} />
                    <Route
                      element={
                        <ProtectedRoute>
                          <AppLayout />
                        </ProtectedRoute>
                      }
                    >
                      <Route index element={<Navigate to="/dashboard" replace />} />
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/operations/delivery" element={<ProtectedRoute requiredPermission="manage_orders"><DeliverySchedulePage /></ProtectedRoute>} />
                      <Route path="/operations/piece-rates" element={<ProtectedRoute requiredPermission="view_reports"><PieceRatePage /></ProtectedRoute>} />
                      <Route path="/inventory" element={<ProtectedRoute requiredPermission="view_inventory"><InventoryPage /></ProtectedRoute>} />
                      <Route path="/inventory/products/:id" element={<ProtectedRoute requiredPermission="view_inventory"><ProductDetailPage /></ProtectedRoute>} />
                      <Route path="/inventory/labels" element={<ProtectedRoute requiredPermission="view_inventory"><BarcodeLabelsPage /></ProtectedRoute>} />
                      <Route path="/inventory/ledger" element={<ProtectedRoute requiredPermission="manage_inventory"><StockLedgerPage /></ProtectedRoute>} />
                      <Route path="/inventory/suppliers" element={<ProtectedRoute requiredPermission="manage_inventory"><SuppliersPage /></ProtectedRoute>} />
                      <Route path="/inventory/purchase-orders" element={<ProtectedRoute requiredPermission="manage_inventory"><PurchaseOrdersPage /></ProtectedRoute>} />
                      <Route path="/inventory/grn" element={<ProtectedRoute requiredPermission="manage_inventory"><GrnPage /></ProtectedRoute>} />
                      <Route path="/inventory/stock-counts" element={<ProtectedRoute requiredPermission="manage_inventory"><StockCountsPage /></ProtectedRoute>} />
                      <Route path="/inventory/transfers" element={<ProtectedRoute requiredPermission="manage_inventory"><StockTransfersPage /></ProtectedRoute>} />
                      <Route path="/customers" element={<ProtectedRoute requiredPermission="manage_customers"><CustomersPage /></ProtectedRoute>} />
                      <Route path="/customers/:id" element={<ProtectedRoute requiredPermission="manage_customers"><CustomerDetailPage /></ProtectedRoute>} />
                      <Route path="/customers/:id/measurements" element={<ProtectedRoute requiredPermission="manage_customers"><MeasurementsPage /></ProtectedRoute>} />
                      <Route path="/orders" element={<ProtectedRoute requiredPermission="manage_orders"><OrdersBoardPage /></ProtectedRoute>} />
                      <Route path="/orders/new" element={<ProtectedRoute requiredPermission="manage_orders"><NewOrderPage /></ProtectedRoute>} />
                      <Route path="/orders/vendors" element={<ProtectedRoute requiredPermission="manage_orders"><VendorsPage /></ProtectedRoute>} />
                      <Route path="/orders/jobs/:id" element={<ProtectedRoute><JobDetailPage /></ProtectedRoute>} />
                      <Route path="/my-jobs" element={<ProtectedRoute requiredPermission="view_assigned_jobs"><MyJobsPage /></ProtectedRoute>} />
                      <Route path="/intake" element={<ProtectedRoute requiredPermission="quick_intake"><QuickIntakePage /></ProtectedRoute>} />
                      <Route path="/billing" element={<ProtectedRoute requiredPermission="manage_billing"><PosPage /></ProtectedRoute>} />
                      <Route path="/invoices" element={<ProtectedRoute requiredPermission="manage_billing"><InvoicesPage /></ProtectedRoute>} />
                      <Route path="/reports" element={<ProtectedRoute requiredPermission="view_reports"><ReportsPage /></ProtectedRoute>} />
                      <Route path="/operations/expenses" element={<ProtectedRoute requiredPermission="view_reports"><ExpensesPage /></ProtectedRoute>} />
                      <Route path="/operations/cash-closing" element={<ProtectedRoute requiredPermission="manage_billing"><CashClosingPage /></ProtectedRoute>} />
                      <Route path="/operations/attendance" element={<ProtectedRoute><AttendancePage /></ProtectedRoute>} />
                      <Route path="/operations/customer-fabric" element={<ProtectedRoute requiredPermission="manage_customers"><CustomerFabricPage /></ProtectedRoute>} />
                      <Route path="/operations/feedback" element={<ProtectedRoute requiredPermission="view_reports"><FeedbackInboxPage /></ProtectedRoute>} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/setup" element={<ProtectedRoute requiredPermission="manage_shop_settings"><SetupWizardPage /></ProtectedRoute>} />
                      <Route path="/scan" element={<ProtectedRoute><QrScanPage /></ProtectedRoute>} />
                      <Route path="/settings/backups" element={<ProtectedRoute requiredPermission="manage_backups"><BackupsPage /></ProtectedRoute>} />
                    </Route>
                    <Route path="*" element={<Navigate to="/dashboard" replace />} />
                  </Routes>
                </Suspense>
              </ErrorBoundary>
            </BrowserRouter>
            <Toaster position="top-right" richColors closeButton />
          </SettingsProvider>
          </LocationProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
