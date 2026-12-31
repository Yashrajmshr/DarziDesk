export type ExpenseCategory = 'rent' | 'salary' | 'electricity' | 'supplies' | 'transport' | 'maintenance' | 'other'
export type ExpensePaymentMethod = 'cash' | 'upi' | 'card' | 'bank'

export interface Expense {
  id: string
  location_id: string
  category: ExpenseCategory
  title: string
  amount_paise: number
  payment_method: ExpensePaymentMethod
  expense_date: string
  bill_storage_path: string
  bill_photo_url: string
  notes: string
  recorded_by: string | null
  is_demo: boolean
  created_at: string
}

export interface CashClosing {
  id: string
  location_id: string
  closing_date: string
  opening_cash_paise: number
  cash_sales_paise: number
  cash_expenses_paise: number
  cash_refunds_paise: number
  expected_cash_paise: number
  counted_cash_paise: number
  variance_paise: number
  variance_reason: string
  status: 'open' | 'closed' | 'reopened'
  closed_by: string | null
  closed_at: string | null
  reopen_reason: string
  is_demo: boolean
}

export interface StaffShift {
  id: string
  name: string
  start_time: string
  end_time: string
  break_minutes: number
  is_active: boolean
}

export interface StaffAttendance {
  id: string
  staff_id: string
  location_id: string
  attendance_date: string
  shift_id: string | null
  status: 'present' | 'absent' | 'half_day' | 'leave'
  check_in: string | null
  check_out: string | null
  notes: string
}

export interface CustomerFabric {
  id: string
  receipt_no: string
  location_id: string
  customer_id: string
  job_id: string | null
  fabric_description: string
  colour: string
  metres_received: number
  metres_used: number
  metres_wasted: number
  metres_returned: number
  metres_balance: number
  photo_storage_path: string
  photo_url: string
  notes: string
  is_demo: boolean
  created_at: string
}

export interface JobFeedback {
  id: string
  job_id: string
  location_id: string | null
  customer_id: string | null
  rating: number
  comment: string
  low_rating_alert: boolean
  rework_opened: boolean
  created_at: string
}
