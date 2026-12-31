import { normalizePhoneDigits } from './quickIntakeHelpers'

export function buildUpiUri(params: {
  upiId: string
  payeeName: string
  amountPaise: number
  note?: string
}): string {
  const rupees = (Math.max(0, params.amountPaise) / 100).toFixed(2)
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim() || 'DarziDesk',
    am: rupees,
    cu: 'INR',
    tn: params.note || 'Order Payment',
  })
  return `upi://pay?${qs.toString()}`
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = normalizePhoneDigits(phone)
  return `https://wa.me/91${digits}?text=${encodeURIComponent(message)}`
}

export function buildSmsLink(phone: string, message: string): string {
  const digits = normalizePhoneDigits(phone)
  return `sms:${digits}?body=${encodeURIComponent(message)}`
}
