import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { formatDateTimeDDMMYYYY } from '@/lib/dates'
import { formatBytes } from '@/lib/utils'
import type { BackupLog } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/common/StateViews'

export function BackupsPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [clearOpen, setClearOpen] = useState(false)

  const backupsQuery = useQuery({
    queryKey: ['backup_logs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('backup_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30)
      if (error) throw error
      return data as BackupLog[]
    },
  })

  const exportBackup = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('export_backup_snapshot')
      if (error) throw error

      const jsonText = JSON.stringify(data, null, 2)
      const blob = new Blob([jsonText], { type: 'application/json' })
      const fileName = `darzidesk-backup-${new Date().toISOString().slice(0, 10)}.json`

      const tables = (data as { tables?: Record<string, unknown[]> })?.tables ?? {}
      const rowCounts: Record<string, number> = {}
      for (const [k, v] of Object.entries(tables)) {
        rowCounts[k] = Array.isArray(v) ? v.length : 0
      }

      await supabase.from('backup_logs').insert({
        triggered_by: user?.id ?? null,
        format: 'json',
        file_name: fileName,
        size_bytes: blob.size,
        row_counts: rowCounts,
        status: 'completed',
      })

      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['backup_logs'] })
      toast.success('Backup JSON downloaded & recorded')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const clearDemo = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('clear_demo_data')
      if (error) throw error
      return data as Record<string, number>
    },
    onSuccess: async (result) => {
      setClearOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['tax_rates'] })
      await queryClient.invalidateQueries({ queryKey: ['enriched_variants'] })
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] })
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
      await queryClient.invalidateQueries({ queryKey: ['enriched_jobs'] })
      await queryClient.invalidateQueries({ queryKey: ['invoices'] })
      await queryClient.invalidateQueries({ queryKey: ['invoice_balances'] })
      await queryClient.invalidateQueries({ queryKey: ['vendors'] })
      await queryClient.invalidateQueries({ queryKey: ['stock_ledger_all'] })
      await queryClient.invalidateQueries({ queryKey: ['audit_logs_recent'] })
      await queryClient.invalidateQueries({ queryKey: ['audit_logs_all'] })
      const total = Object.values(result ?? {}).reduce((a, b) => a + Number(b || 0), 0)
      toast.success(`Cleared ${total} demo record(s). Real shop data was untouched.`)
    },
    onError: (err) => toast.error((err as Error).message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Backups &amp; Data Management</h1>
        <p className="text-sm text-muted-foreground">
          Owner-only tools for exporting shop data snapshots and removing seeded demo records.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Export Full Data Backup</CardTitle>
            <CardDescription>
              Downloads a complete JSON snapshot of all current shop tables directly from PostgreSQL.
              For automated daily off-site backups, enable Point-in-Time / Daily Backups in your Supabase dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => exportBackup.mutate()} disabled={exportBackup.isPending} size="lg">
              {exportBackup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download JSON Backup
            </Button>
          </CardContent>
        </Card>

        <Card className="border-amber-200 dark:border-amber-900/50">
          <CardHeader>
            <CardTitle>Clear Demo Data</CardTitle>
            <CardDescription>
              Safely deletes only rows tagged <code className="rounded bg-muted px-1">is_demo = true</code> (seeded from{' '}
              <code className="rounded bg-muted px-1">supabase/seed_demo.sql</code>). Real shop records are never affected.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
              <AlertDialogTrigger asChild>
                <Button variant="destructive">
                  <Trash2 className="h-4 w-4" /> Clear Demo Data
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear all demo records?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently deletes seeded demo rows across all modules. Your real shop data and user accounts will remain untouched. This action is logged in the audit trail.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => clearDemo.mutate()} disabled={clearDemo.isPending}>
                    {clearDemo.isPending ? 'Clearing...' : 'Yes, clear demo data'}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Export History</CardTitle>
          <CardDescription>Recorded manual backup downloads</CardDescription>
        </CardHeader>
        <CardContent>
          {backupsQuery.isLoading ? (
            <LoadingState rows={3} />
          ) : backupsQuery.error ? (
            <ErrorState message={(backupsQuery.error as Error).message} onRetry={() => backupsQuery.refetch()} />
          ) : (backupsQuery.data ?? []).length === 0 ? (
            <EmptyState
              title="No backups exported yet"
              description="Click 'Download JSON Backup' above to generate and record your first snapshot."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 pr-4">File</th>
                    <th className="py-3 pr-4">Format</th>
                    <th className="py-3 pr-4">Size</th>
                    <th className="py-3 pr-4">Exported On</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(backupsQuery.data ?? []).map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 pr-4 font-medium">{b.file_name}</td>
                      <td className="py-3 pr-4 uppercase text-xs text-muted-foreground">{b.format}</td>
                      <td className="py-3 pr-4 text-muted-foreground">{formatBytes(b.size_bytes)}</td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">{formatDateTimeDDMMYYYY(b.created_at)}</td>
                      <td className="py-3">
                        <Badge variant={b.status === 'completed' ? 'success' : 'destructive'}>{b.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
