import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useLocationContext } from '@/contexts/LocationContext'
import { todayISO } from '@/lib/dates'
import { hasPermission } from '@/lib/roles'
import type { StaffAttendance, StaffShift } from '@/lib/operationsTypes'
import type { Profile } from '@/lib/types'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LoadingState } from '@/components/common/StateViews'

export function AttendancePage() {
  const queryClient = useQueryClient()
  const { profile } = useAuth()
  const { activeLocation, locations } = useLocationContext()
  const canManage = hasPermission(profile?.role, 'view_cost_prices') // Owner & Manager

  const [date, setDate] = useState(todayISO())
  const monthPrefix = date.slice(0, 7)

  const staffQuery = useQuery({
    queryKey: ['attendance_staff'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('id, full_name, role').eq('is_active', true).order('full_name')
      if (error) throw error
      return data as Pick<Profile, 'id' | 'full_name' | 'role'>[]
    },
  })

  const shiftsQuery = useQuery({
    queryKey: ['staff_shifts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('staff_shifts').select('*').eq('is_active', true).order('start_time')
      if (error) throw error
      return data as StaffShift[]
    },
  })

  const attendanceQuery = useQuery({
    queryKey: ['staff_attendance', monthPrefix],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('staff_attendance')
        .select('*')
        .gte('attendance_date', `${monthPrefix}-01`)
        .lte('attendance_date', `${monthPrefix}-31`)
      if (error) throw error
      return data as StaffAttendance[]
    },
  })

  const markAttendance = useMutation({
    mutationFn: async (params: { staffId: string; status: StaffAttendance['status']; shiftId?: string | null }) => {
      const locId = activeLocation?.id ?? locations[0]?.id
      if (!locId) throw new Error('Select a showroom first')
      const { error } = await supabase.from('staff_attendance').upsert(
        {
          staff_id: params.staffId,
          location_id: locId,
          attendance_date: date,
          shift_id: params.shiftId ?? shiftsQuery.data?.[0]?.id ?? null,
          status: params.status,
          check_in: params.status === 'present' || params.status === 'half_day' ? new Date().toISOString() : null,
          marked_by: profile?.id ?? null,
        },
        { onConflict: 'staff_id,attendance_date' },
      )
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['staff_attendance', monthPrefix] })
      toast.success('Attendance updated')
    },
    onError: (err) => toast.error((err as Error).message),
  })

  const dayMap = useMemo(() => {
    const m = new Map<string, StaffAttendance>()
    for (const a of attendanceQuery.data ?? []) {
      if (a.attendance_date === date) m.set(a.staff_id, a)
    }
    return m
  }, [attendanceQuery.data, date])

  const monthlySummary = useMemo(() => {
    const summary = new Map<string, { present: number; half: number; absent: number; leave: number }>()
    for (const a of attendanceQuery.data ?? []) {
      const cur = summary.get(a.staff_id) ?? { present: 0, half: 0, absent: 0, leave: 0 }
      if (a.status === 'present') cur.present += 1
      else if (a.status === 'half_day') cur.half += 1
      else if (a.status === 'absent') cur.absent += 1
      else cur.leave += 1
      summary.set(a.staff_id, cur)
    }
    return summary
  }, [attendanceQuery.data])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Attendance &amp; Shifts</h1>
          <p className="text-sm text-muted-foreground">
            Daily shift check-in and monthly attendance summary for salary calculation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="att-date" className="text-xs">Date</Label>
          <Input id="att-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarCheck className="h-4 w-4 text-primary" /> Daily Attendance ({date})
          </CardTitle>
          <CardDescription>Shifts: {(shiftsQuery.data ?? []).map((s) => s.name).join(' · ')}</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {staffQuery.isLoading ? (
            <div className="p-6"><LoadingState rows={4} /></div>
          ) : (
            (staffQuery.data ?? []).map((s) => {
              const rec = dayMap.get(s.id)
              const sum = monthlySummary.get(s.id) ?? { present: 0, half: 0, absent: 0, leave: 0 }
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5">
                  <div>
                    <div className="font-semibold text-sm">{s.full_name}</div>
                    <div className="text-xs text-muted-foreground">
                      Month ({monthPrefix}): <strong>{sum.present}</strong> P · <strong>{sum.half}</strong> HD · <strong>{sum.absent}</strong> A · <strong>{sum.leave}</strong> L
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canManage ? (
                      <Select
                        value={rec?.status ?? 'unmarked'}
                        onValueChange={(v) => {
                          if (v !== 'unmarked') {
                            markAttendance.mutate({ staffId: s.id, status: v as StaffAttendance['status'] })
                          }
                        }}
                      >
                        <SelectTrigger className="w-36 h-9">
                          <SelectValue placeholder="Mark status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unmarked" disabled>Not marked</SelectItem>
                          <SelectItem value="present">Present</SelectItem>
                          <SelectItem value="half_day">Half Day</SelectItem>
                          <SelectItem value="absent">Absent</SelectItem>
                          <SelectItem value="leave">Leave</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant={rec?.status === 'present' ? 'success' : 'secondary'} className="capitalize">
                        {rec?.status ?? 'Not marked'}
                      </Badge>
                    )}
                    {markAttendance.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                  </div>
                </div>
              )
            })
          )}
        </CardContent>
      </Card>
    </div>
  )
}
