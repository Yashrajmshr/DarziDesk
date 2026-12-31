import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import { isJobOverdue } from '@/lib/orderHelpers'
import type {
  AssignableStaff,
  EnrichedJob,
  ServiceJob,
  ServiceOrder,
  WorkflowStage,
} from '@/lib/orderTypes'

export function useWorkflowStages() {
  return useQuery({
    queryKey: ['workflow_stages'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workflow_stages')
        .select('*')
        .order('order_type')
        .order('sort_order')
      if (error) throw error
      return data as WorkflowStage[]
    },
  })
}

export function useAssignableStaff() {
  return useQuery({
    queryKey: ['assignable_staff'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_assignable_staff')
      if (error) throw error
      return (data ?? []) as AssignableStaff[]
    },
  })
}

export function useEnrichedJobs() {
  const { profile } = useAuth()
  const canSeePrices = hasPermission(profile?.role, 'manage_orders')

  return useQuery({
    queryKey: ['enriched_jobs', canSeePrices, profile?.id],
    queryFn: async (): Promise<EnrichedJob[]> => {
      const [jobsRes, ordersRes, stagesRes, staffRes] = await Promise.all([
        supabase.from('service_jobs').select('*').order('due_date', { ascending: true }),
        supabase.from('service_orders').select('*'),
        supabase.from('workflow_stages').select('*').order('sort_order'),
        supabase.rpc('list_assignable_staff'),
      ])

      if (jobsRes.error) throw jobsRes.error
      if (ordersRes.error) throw ordersRes.error
      if (stagesRes.error) throw stagesRes.error

      let priceMap = new Map<string, number>()
      if (canSeePrices) {
        const pr = await supabase.from('service_job_prices').select('job_id, unit_price_paise')
        if (!pr.error && pr.data) {
          priceMap = new Map(pr.data.map((r: { job_id: string; unit_price_paise: number }) => [r.job_id, r.unit_price_paise]))
        }
      }

      const orderMap = new Map((ordersRes.data as ServiceOrder[]).map((o) => [o.id, o]))
      const stageMap = new Map((stagesRes.data as WorkflowStage[]).map((s) => [s.id, s]))
      const staffMap = new Map(((staffRes.data ?? []) as AssignableStaff[]).map((s) => [s.id, s.full_name]))

      return (jobsRes.data as ServiceJob[]).map((j) => {
        const ord = orderMap.get(j.order_id)
        const st = stageMap.get(j.current_stage_id)
        const isTerminal = st?.is_terminal ?? false
        return {
          ...j,
          order_no: ord?.order_no ?? '—',
          customer_id: ord?.customer_id ?? '',
          customer_name: ord?.customer_name_snapshot ?? 'Customer',
          stage_name: st?.name ?? '—',
          stage_color: st?.color_hex ?? '#64748b',
          stage_order: st?.sort_order ?? 0,
          is_terminal: isTerminal,
          assigned_staff_name: j.assigned_staff_id ? (staffMap.get(j.assigned_staff_id) ?? 'Staff') : 'Unassigned',
          is_overdue: isJobOverdue({
            dueDate: j.due_date,
            isTerminal,
            specialState: j.special_state,
          }),
          unit_price_paise: canSeePrices ? (priceMap.get(j.id) ?? 0) : null,
        } satisfies EnrichedJob
      })
    },
  })
}
