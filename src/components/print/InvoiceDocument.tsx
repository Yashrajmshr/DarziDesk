import { formatDateDDMMYYYY } from '@/lib/dates'
import { formatPaise, formatTaxBps } from '@/lib/money'
import { PAYMENT_METHOD_LABELS, type Invoice, type InvoiceItem, type Payment } from '@/lib/billingTypes'
import type { PrintSize } from './PrintPreviewModal'

export function InvoiceDocument({
  invoice,
  items,
  payments,
  netPaidPaise,
  balancePaise,
  size,
  thermalFooter,
  a4Terms,
}: {
  invoice: Invoice
  items: InvoiceItem[]
  payments: Payment[]
  netPaidPaise: number
  balancePaise: number
  size: PrintSize
  thermalFooter?: string
  a4Terms?: string
}) {
  const isThermal = size === '58mm' || size === '80mm'
  const docTitle =
    invoice.doc_type === 'estimate'
      ? 'ESTIMATE'
      : invoice.doc_type === 'credit_note'
        ? 'CREDIT / REFUND NOTE'
        : invoice.doc_type === 'exchange_note'
          ? 'EXCHANGE NOTE'
          : 'TAX INVOICE'

  if (isThermal) {
    return (
      <div className="space-y-2 text-[10px] leading-tight">
        <div className="text-center border-b border-dashed border-slate-400 pb-1.5">
          <div className="font-bold tracking-wide">{docTitle}</div>
          <div className="font-mono">{invoice.invoice_no}</div>
          <div>Date: {formatDateDDMMYYYY(invoice.invoice_date)}</div>
        </div>

        <div className="border-b border-dashed border-slate-400 pb-1.5">
          <div className="font-semibold">{invoice.customer_name_snapshot}</div>
          {invoice.customer_phone_snapshot && <div>Ph: {invoice.customer_phone_snapshot}</div>}
        </div>

        <div className="space-y-1 border-b border-dashed border-slate-400 pb-1.5">
          {items.map((it) => (
            <div key={it.id}>
              <div className="font-medium">{it.description}</div>
              <div className="flex justify-between text-[9px] text-slate-700">
                <span>
                  {it.qty} {it.unit} × {formatPaise(it.unit_price_paise)} ({formatTaxBps(it.tax_rate_bps)})
                </span>
                <span className="font-semibold text-black">{formatPaise(it.line_total_paise)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-0.5 text-[10px]">
          {invoice.discount_paise > 0 && (
            <div className="flex justify-between"><span>Discount</span><span>−{formatPaise(invoice.discount_paise)}</span></div>
          )}
          <div className="flex justify-between"><span>Taxable</span><span>{formatPaise(invoice.taxable_paise)}</span></div>
          {invoice.is_interstate ? (
            <div className="flex justify-between"><span>IGST</span><span>{formatPaise(invoice.igst_paise)}</span></div>
          ) : (
            <>
              <div className="flex justify-between"><span>CGST</span><span>{formatPaise(invoice.cgst_paise)}</span></div>
              <div className="flex justify-between"><span>SGST</span><span>{formatPaise(invoice.sgst_paise)}</span></div>
            </>
          )}
          <div className="flex justify-between border-t border-slate-400 pt-1 text-xs font-bold">
            <span>TOTAL</span>
            <span>{formatPaise(invoice.total_paise)}</span>
          </div>
          {invoice.doc_type === 'tax_invoice' && (
            <>
              <div className="flex justify-between"><span>Paid</span><span>{formatPaise(netPaidPaise)}</span></div>
              <div className="flex justify-between font-bold"><span>Balance Due</span><span>{formatPaise(balancePaise)}</span></div>
            </>
          )}
        </div>

        {payments.length > 0 && (
          <div className="border-t border-dashed border-slate-400 pt-1.5 space-y-0.5 text-[9px]">
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between">
                <span>{p.direction === 'out' ? 'Refund' : PAYMENT_METHOD_LABELS[p.method]} ({p.receipt_no})</span>
                <span>{p.direction === 'out' ? '−' : ''}{formatPaise(p.amount_paise)}</span>
              </div>
            ))}
          </div>
        )}

        {thermalFooter && (
          <div className="border-t border-dashed border-slate-400 pt-2 text-center text-[9px] text-slate-600">
            {thermalFooter}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="flex justify-between border-b border-slate-300 pb-3">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Billed To</div>
          <div className="text-sm font-bold">{invoice.customer_name_snapshot}</div>
          {invoice.customer_phone_snapshot && <div>Ph: {invoice.customer_phone_snapshot}</div>}
          {invoice.customer_gstin_snapshot && <div className="font-mono">GSTIN: {invoice.customer_gstin_snapshot}</div>}
        </div>
        <div className="text-right">
          <div className="text-sm font-bold">{docTitle}</div>
          <div className="font-mono font-semibold">{invoice.invoice_no}</div>
          <div>Date: {formatDateDDMMYYYY(invoice.invoice_date)}</div>
          <div>Place of Supply: {invoice.place_of_supply_code} ({invoice.is_interstate ? 'Interstate IGST' : 'Intrastate CGST/SGST'})</div>
        </div>
      </div>

      <table className="w-full border border-slate-300 text-[11px]">
        <thead className="bg-slate-100">
          <tr className="text-left">
            <th className="border border-slate-300 px-2 py-1.5">#</th>
            <th className="border border-slate-300 px-2 py-1.5">Item / Service</th>
            <th className="border border-slate-300 px-2 py-1.5">HSN/SAC</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Qty</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Rate</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">GST</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, idx) => (
            <tr key={it.id}>
              <td className="border border-slate-300 px-2 py-1">{idx + 1}</td>
              <td className="border border-slate-300 px-2 py-1 font-medium">{it.description}</td>
              <td className="border border-slate-300 px-2 py-1 font-mono text-[10px]">{it.hsn_sac || '—'}</td>
              <td className="border border-slate-300 px-2 py-1 text-right">{it.qty} {it.unit}</td>
              <td className="border border-slate-300 px-2 py-1 text-right">{formatPaise(it.unit_price_paise)}</td>
              <td className="border border-slate-300 px-2 py-1 text-right">{formatTaxBps(it.tax_rate_bps)}</td>
              <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{formatPaise(it.line_total_paise)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid grid-cols-12 gap-4 items-start">
        <div className="col-span-7 space-y-2">
          {payments.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 mb-1">Payments / Receipts</div>
              <table className="w-full border border-slate-300 text-[10px]">
                <thead className="bg-slate-50">
                  <tr className="text-left">
                    <th className="border border-slate-300 px-2 py-1">Receipt</th>
                    <th className="border border-slate-300 px-2 py-1">Mode</th>
                    <th className="border border-slate-300 px-2 py-1">Ref</th>
                    <th className="border border-slate-300 px-2 py-1 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="border border-slate-300 px-2 py-1 font-mono">{p.receipt_no}</td>
                      <td className="border border-slate-300 px-2 py-1">{p.direction === 'out' ? 'Refund' : PAYMENT_METHOD_LABELS[p.method]}</td>
                      <td className="border border-slate-300 px-2 py-1">{p.reference_no || '—'}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">
                        {p.direction === 'out' ? '−' : ''}{formatPaise(p.amount_paise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {a4Terms && (
            <div className="text-[10px] text-slate-600 pt-2">
              <div className="font-semibold text-slate-700">Terms &amp; Conditions</div>
              <p className="leading-snug">{a4Terms}</p>
            </div>
          )}
        </div>

        <div className="col-span-5 rounded border border-slate-300 p-3 space-y-1">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatPaise(invoice.subtotal_paise)}</span></div>
          {invoice.discount_paise > 0 && (
            <div className="flex justify-between text-red-700"><span>Discount</span><span>−{formatPaise(invoice.discount_paise)}</span></div>
          )}
          <div className="flex justify-between"><span>Taxable Value</span><span>{formatPaise(invoice.taxable_paise)}</span></div>
          {invoice.is_interstate ? (
            <div className="flex justify-between"><span>IGST</span><span>{formatPaise(invoice.igst_paise)}</span></div>
          ) : (
            <>
              <div className="flex justify-between"><span>CGST</span><span>{formatPaise(invoice.cgst_paise)}</span></div>
              <div className="flex justify-between"><span>SGST</span><span>{formatPaise(invoice.sgst_paise)}</span></div>
            </>
          )}
          <div className="flex justify-between border-t border-slate-400 pt-1.5 text-sm font-bold">
            <span>Grand Total</span>
            <span>{formatPaise(invoice.total_paise)}</span>
          </div>
          {invoice.doc_type === 'tax_invoice' && (
            <>
              <div className="flex justify-between pt-1"><span>Net Paid</span><span className="text-emerald-700 font-semibold">{formatPaise(netPaidPaise)}</span></div>
              <div className="flex justify-between font-bold text-slate-900"><span>Balance Due</span><span>{formatPaise(balancePaise)}</span></div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
