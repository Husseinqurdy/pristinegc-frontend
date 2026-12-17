/** Live preview of the invoice maths. The server recalculates and is the source of truth;
 *  keep this in step with backend finance/invoice.py. */
export type InvoiceInput = {
  lines: { quantity: string | number; unit_price: string | number }[]
  discount_type: 'amount' | 'percent'
  discount_value: string | number
  vat_percent: string | number
  wht_percent: string | number
  previous_balance: string | number
}

const n = (v: string | number | undefined) => {
  const x = typeof v === 'number' ? v : parseFloat(v ?? '')
  return Number.isFinite(x) ? x : 0
}
const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100

export function computeInvoice(i: InvoiceInput) {
  const subtotal = r2(i.lines.reduce((sum, l) => sum + n(l.quantity) * n(l.unit_price), 0))
  const rawDiscount = i.discount_type === 'percent' ? (subtotal * n(i.discount_value)) / 100 : n(i.discount_value)
  const discount = Math.min(r2(rawDiscount), subtotal)
  const taxable = r2(subtotal - discount)
  const vat = r2((taxable * n(i.vat_percent)) / 100)
  const wht = r2((taxable * n(i.wht_percent)) / 100)
  const previous = r2(n(i.previous_balance))
  return { subtotal, discount, taxable, vat, wht, previous, total: r2(taxable + vat - wht + previous) }
}
