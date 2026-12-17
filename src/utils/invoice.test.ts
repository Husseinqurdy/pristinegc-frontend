import { describe, expect, it } from 'vitest'
import { computeInvoice } from './invoice'

describe('computeInvoice', () => {
  it('adds VAT, deducts WHT and adds the previous balance', () => {
    const r = computeInvoice({
      lines: [{ quantity: 1, unit_price: 100000 }, { quantity: 2, unit_price: 50000 }],
      discount_type: 'amount', discount_value: 20000, vat_percent: 18, wht_percent: 5, previous_balance: 30000,
    })
    expect(r).toMatchObject({ subtotal: 200000, discount: 20000, vat: 32400, wht: 9000, total: 233400 })
  })

  it('handles a percent discount, blanks and a discount larger than the subtotal', () => {
    const base = { lines: [{ quantity: '1', unit_price: '1000' }], vat_percent: '', wht_percent: '', previous_balance: '' }
    expect(computeInvoice({ ...base, discount_type: 'percent', discount_value: '10' }).total).toBe(900)
    expect(computeInvoice({ ...base, discount_type: 'amount', discount_value: '5000' }).total).toBe(0)
  })
})
