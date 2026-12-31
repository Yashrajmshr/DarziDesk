/**
 * Date formatting helpers for DarziDesk.
 * Shop standard: DD-MM-YYYY in Asia/Kolkata timezone.
 */

const IST_TIMEZONE = 'Asia/Kolkata'

const istDatePartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const istDateTimePartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
})

function parseDateInput(value: Date | string | number): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  // Handle pure YYYY-MM-DD strings without timezone shift
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const [y, m, d] = value.trim().split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
    return Number.isNaN(dt.getTime()) ? null : dt
  }
  const dt = new Date(value)
  return Number.isNaN(dt.getTime()) ? null : dt
}

export function formatDateDDMMYYYY(value: Date | string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const dt = parseDateInput(value)
  if (!dt) return '—'
  const parts = istDatePartsFormatter.formatToParts(dt)
  const day = parts.find((p) => p.type === 'day')?.value ?? ''
  const month = parts.find((p) => p.type === 'month')?.value ?? ''
  const year = parts.find((p) => p.type === 'year')?.value ?? ''
  return `${day}-${month}-${year}`
}

export function formatDateTimeDDMMYYYY(value: Date | string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const dt = parseDateInput(value)
  if (!dt) return '—'
  const parts = istDateTimePartsFormatter.formatToParts(dt)
  const day = parts.find((p) => p.type === 'day')?.value ?? ''
  const month = parts.find((p) => p.type === 'month')?.value ?? ''
  const year = parts.find((p) => p.type === 'year')?.value ?? ''
  const hour = parts.find((p) => p.type === 'hour')?.value ?? ''
  const minute = parts.find((p) => p.type === 'minute')?.value ?? ''
  const dayPeriod = parts.find((p) => p.type === 'dayPeriod')?.value?.toUpperCase() ?? ''
  return `${day}-${month}-${year} ${hour}:${minute} ${dayPeriod}`
}

export function todayISO(): string {
  const parts = istDatePartsFormatter.formatToParts(new Date())
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026'
  return `${year}-${month}-${day}`
}
