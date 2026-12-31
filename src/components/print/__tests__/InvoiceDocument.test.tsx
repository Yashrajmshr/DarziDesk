import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { InvoiceDocument } from '@/components/print/InvoiceDocument'
import type { Invoice, InvoiceItem, Payment } from '@/lib/billingTypes'

const sampleInvoice: Invoice = {
  id: 'inv-1',
  invoice_no: 'INV-0001',
  doc_type: 'tax_invoice',
  customer_id: 'c-1',
  customer_name_snapshot: 'Arjun Kulkarni',
  customer_phone_snapshot: '9820112233',
  customer_gstin_snapshot: '',
  parent_invoice_id: null,
  invoice_date: '2026-12-30',
  place_of_supply_code: '27',
  is_interstate: false,
  prices_include_gst: true,
  subtotal_paise: 149900,
  discount_paise: 0,
  taxable_paise: 133839,
  cgst_paise: 8030,
  sgst_paise: 8031,
  igst_paise: 0,
  round_off_paise: 0,
  total_paise: 149900,
  status: 'final',
  notes: '',
  is_demo: false,
  created_at: '2026-12-30T10:00:00Z',
}

const sampleItems: InvoiceItem[] = [
  {
    id: 'it-1',
    invoice_id: 'inv-1',
    line_type: 'retail',
    variant_id: 'v-1',
    job_id: null,
    description: 'Classic White Shirt',
    hsn_sac: '6205',
    qty: 1,
    unit: 'piece',
    unit_price_paise: 149900,
    discount_paise: 0,
    taxable_paise: 133839,
    tax_rate_bps: 1200,
    cgst_paise: 8030,
    sgst_paise: 8031,
    igst_paise: 0,
    line_total_paise: 149900,
  },
]

const samplePayments: Payment[] = [
  {
    id: 'p-1',
    receipt_no: 'RCP-0001',
    invoice_id: 'inv-1',
    customer_id: 'c-1',
    direction: 'in',
    method: 'upi',
    amount_paise: 100000,
    reference_no: 'UPI-99',
    confirmed: true,
    notes: '',
    paid_at: '2026-12-30T10:05:00Z',
  },
]

describe('InvoiceDocument print layouts', () => {
  it('renders A4 GST invoice with CGST/SGST and balance due', () => {
    render(
      <InvoiceDocument
        invoice={sampleInvoice}
        items={sampleItems}
        payments={samplePayments}
        netPaidPaise={100000}
        balancePaise={49900}
        size="a4"
      />,
    )
    expect(screen.getByText('TAX INVOICE')).toBeInTheDocument()
    expect(screen.getByText('CGST')).toBeInTheDocument()
    expect(screen.getByText('SGST')).toBeInTheDocument()
    expect(screen.getByText('₹499.00')).toBeInTheDocument()
    expect(screen.getByText(/30-12-2026/)).toBeInTheDocument()
  })

  it('renders 58mm thermal layout with footer', () => {
    render(
      <InvoiceDocument
        invoice={sampleInvoice}
        items={sampleItems}
        payments={samplePayments}
        netPaidPaise={100000}
        balancePaise={49900}
        size="58mm"
        thermalFooter="Thank you for visiting!"
      />,
    )
    expect(screen.getByText('INV-0001')).toBeInTheDocument()
    expect(screen.getByText('Thank you for visiting!')).toBeInTheDocument()
  })
})
