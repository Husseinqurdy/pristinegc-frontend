import { useEffect, useState, type FormEvent } from 'react'
import { Plus, Pencil, Trash2, Loader2, Receipt, FileDown, Settings2, X } from 'lucide-react'
import DataTable, { type Column } from '../components/DataTable'
import Drawer from '../components/Drawer'
import EmptyState from '../components/EmptyState'
import Button from '../components/Button'
import ConfirmDialog from '../components/ConfirmDialog'
import { inputClass, labelClass } from '../styles/form'
import { downloadBlob } from '../utils/download'
import ServiceCatalogDrawer from '../components/ServiceCatalogDrawer'
import { apiErrorMessage } from '../api/client'
import { computeInvoice } from '../utils/invoice'
import {
  servicePaymentsApi, serviceItemsApi, serviceSettingsApi, clientsApi, formatTZS,
  type ServicePayment, type ServiceItem, type ServiceLine, type Client,
} from '../api/finance'
import { useAuth } from '../context/AuthContext'

const statusStyles: Record<string, string> = {
  unpaid: 'bg-rose-50 text-rose-700', partial: 'bg-amber-50 text-amber-700', paid: 'bg-emerald-50 text-emerald-700',
}
const statusLabel: Record<string, string> = { unpaid: 'Unpaid', partial: 'Partially paid', paid: 'Paid' }

const emptyLine = (): ServiceLine => ({ description: '', quantity: '1', unit_price: '' })

const emptyForm = {
  client: '', date: new Date().toISOString().slice(0, 10), notes: '', amount_paid: '0',
  discount_type: 'amount' as 'amount' | 'percent', discount_value: '0',
  vat_percent: '0', wht_percent: '0', previous_balance: '0',
  total_amount_due: '', // only used when editing an old invoice that has no service lines
}

export default function ServicePayments() {
  const { user } = useAuth()
  const isAccountant = user?.role === 'accountant'
  const [entries, setEntries] = useState<ServicePayment[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<ServicePayment | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ServicePayment | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [catalog, setCatalog] = useState<ServiceItem[]>([])
  const [showCatalog, setShowCatalog] = useState(false)
  const [taxDefaults, setTaxDefaults] = useState({ vat: '0', wht: '0' })
  const [lines, setLines] = useState<ServiceLine[]>([emptyLine()])
  const [formError, setFormError] = useState('')

  const [form, setForm] = useState(emptyForm)
  const legacy = !!editing && editing.lines.length === 0
  const calc = computeInvoice({ lines, ...form })

  async function load() {
    setLoading(true)
    setEntries(await servicePaymentsApi.list())
    setLoading(false)
  }

  async function loadCatalog() {
    const [items, settings] = await Promise.all([serviceItemsApi.list(), serviceSettingsApi.get()])
    setCatalog(items.filter((i) => i.is_active))
    setTaxDefaults({ vat: String(parseFloat(settings.default_vat_percent)), wht: String(parseFloat(settings.default_wht_percent)) })
  }

  useEffect(() => {
    load()
    if (isAccountant) { clientsApi.list().then(setClients); loadCatalog() }
  }, [])

  async function prefillPreviousBalance(clientId: string, excludeId?: string) {
    if (!clientId) return
    try {
      const { previous_balance } = await servicePaymentsApi.previousBalance(clientId, excludeId)
      setForm((f) => (f.client === clientId ? { ...f, previous_balance: String(parseFloat(previous_balance)) } : f))
    } catch { /* leave the value as it is; the accountant can type it */ }
  }

  function openCreate() {
    setEditing(null)
    setForm({ ...emptyForm, vat_percent: taxDefaults.vat, wht_percent: taxDefaults.wht })
    setLines([emptyLine()])
    setFormError('')
    setShowForm(true)
  }

  function openEdit(p: ServicePayment) {
    setEditing(p)
    setForm({
      client: p.client, date: p.date, notes: p.notes, amount_paid: p.amount_paid,
      discount_type: p.discount_type, discount_value: p.discount_value,
      vat_percent: p.vat_percent, wht_percent: p.wht_percent, previous_balance: p.previous_balance,
      total_amount_due: p.total_amount_due,
    })
    setLines(p.lines.length ? p.lines.map((l) => ({ description: l.description, quantity: l.quantity, unit_price: l.unit_price })) : [emptyLine()])
    setFormError('')
    setShowForm(true)
  }

  function setLine(i: number, patch: Partial<ServiceLine>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))
  }

  function pickService(i: number, itemId: string) {
    const item = catalog.find((c) => c.id === itemId)
    if (item) setLine(i, { description: item.name, unit_price: String(parseFloat(item.default_price)) })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError('')
    if (!form.client) { setFormError('Please choose a client.'); return }
    setSaving(true)
    try {
      if (legacy) {
        await servicePaymentsApi.update(editing!.id, {
          client: form.client, date: form.date, notes: form.notes,
          total_amount_due: form.total_amount_due, amount_paid: form.amount_paid,
        })
      } else {
        const used = lines.filter((l) => l.description.trim() || l.unit_price)
        if (used.length === 0 || used.some((l) => !l.description.trim() || !l.unit_price)) {
          setFormError('Each line needs a description and a price.')
          setSaving(false)
          return
        }
        const payload = {
          client: form.client, date: form.date, notes: form.notes, amount_paid: form.amount_paid || '0',
          discount_type: form.discount_type, discount_value: form.discount_value || '0',
          vat_percent: form.vat_percent || '0', wht_percent: form.wht_percent || '0',
          previous_balance: form.previous_balance || '0',
          lines: used.map((l) => ({ description: l.description.trim(), quantity: l.quantity || '1', unit_price: l.unit_price })),
        }
        if (editing) await servicePaymentsApi.update(editing.id, payload)
        else await servicePaymentsApi.create(payload)
      }
      setShowForm(false)
      load()
    } catch (err) {
      setFormError(apiErrorMessage(err, 'Could not save the invoice.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await servicePaymentsApi.remove(deleteTarget.id)
      setEntries((prev) => prev.filter((x) => x.id !== deleteTarget.id))
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  async function handleDownload(p: ServicePayment) {
    setDownloadingId(p.id)
    try {
      const response = await servicePaymentsApi.downloadPdf(p.id)
      downloadBlob(response.data, `${p.status === 'paid' ? 'receipt' : 'invoice'}-${p.date}.pdf`)
    } finally {
      setDownloadingId(null)
    }
  }

  const columns: Column<ServicePayment>[] = [
    { header: 'Date', isMobileTitle: true, cell: (p) => <span className="font-medium">{p.date}</span> },
    ...(isAccountant ? [{ header: 'Client', cell: (p: ServicePayment) => p.client_name } as Column<ServicePayment>] : []),
    { header: 'Total fee', align: 'right', cell: (p) => formatTZS(p.total_amount_due) },
    { header: 'Paid', align: 'right', cell: (p) => formatTZS(p.amount_paid) },
    { header: 'Balance', align: 'right', cell: (p) => <span className="font-medium text-navy-950">{formatTZS(p.balance)}</span> },
    { header: 'Status', cell: (p) => <span className={`text-xs px-2 py-1 rounded-full ${statusStyles[p.status]}`}>{statusLabel[p.status]}</span> },
  ]

  return (
    <>
      <div className="flex items-center justify-between mb-6 gap-3">
        <p className="text-slate-ink text-sm hidden sm:block">
          {isAccountant ? 'Fees you charge clients for bookkeeping services.' : 'History of your payments to your accountant.'}
        </p>
        {isAccountant && (
          <div className="flex items-center gap-2 ml-auto sm:ml-0">
            <Button variant="secondary" onClick={() => setShowCatalog(true)} icon={<Settings2 className="w-4 h-4" />}>My services</Button>
            <Button onClick={openCreate} icon={<Plus className="w-4 h-4" />}>New invoice</Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16 text-slate-ink"><Loader2 className="w-5 h-5 animate-spin" /></div>
      ) : entries.length === 0 ? (
        <EmptyState icon={Receipt} title="No payments recorded yet" />
      ) : (
        <DataTable
          columns={columns}
          data={entries}
          actions={(p) => (
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleDownload(p)}
                disabled={downloadingId === p.id}
                className="text-slate-ink hover:text-navy-900 disabled:opacity-50"
                title={p.status === 'paid' ? 'Download receipt (PDF)' : 'Download invoice (PDF)'}
              >
                {downloadingId === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
              </button>
              {isAccountant && (
                <>
                  <button onClick={() => openEdit(p)} className="text-slate-ink hover:text-navy-900" title="Edit"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => setDeleteTarget(p)} className="text-slate-ink hover:text-rose-600" title="Delete"><Trash2 className="w-4 h-4" /></button>
                </>
              )}
            </div>
          )}
        />
      )}

      <Drawer open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit invoice' : 'New invoice'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div><label className={labelClass}>Client *</label>
            <select
              value={form.client}
              onChange={(e) => {
                setForm({ ...form, client: e.target.value })
                if (!editing) prefillPreviousBalance(e.target.value)
              }}
              className={inputClass}
            >
              <option value="">-- Select client --</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.business_name}</option>)}
            </select></div>
          <div><label className={labelClass}>Date</label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputClass} /></div>

          {legacy ? (
            <div><label className={labelClass}>Total fee (TZS) *</label>
              <input type="number" value={form.total_amount_due} onChange={(e) => setForm({ ...form, total_amount_due: e.target.value })} className={inputClass} />
              <p className="text-xs text-slate-ink mt-1">This invoice was recorded as a single total, before itemised invoices existed.</p></div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-sm text-navy-900">Services *</label>
                  <button type="button" onClick={() => setShowCatalog(true)} className="text-xs text-navy-900 underline">Manage my services</button>
                </div>
                <div className="space-y-3">
                  {lines.map((l, i) => (
                    <div key={i} className="rounded-lg border border-navy-100 p-3 space-y-2">
                      <div className="flex gap-2">
                        {catalog.length > 0 && (
                          <select value="" onChange={(e) => pickService(i, e.target.value)} className={`${inputClass} !w-40`} aria-label="Pick a service">
                            <option value="">Pick service…</option>
                            {catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        )}
                        <input value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} placeholder="Description" className={inputClass} />
                        {lines.length > 1 && (
                          <button type="button" onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))} className="text-slate-ink hover:text-rose-600" title="Remove line">
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 items-center">
                        <input type="number" min="0" step="0.01" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} placeholder="Qty" aria-label="Quantity" className={inputClass} />
                        <input type="number" min="0" step="0.01" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: e.target.value })} placeholder="Unit price" aria-label="Unit price" className={inputClass} />
                        <span className="text-sm text-right text-navy-950">{formatTZS(String((parseFloat(l.quantity) || 0) * (parseFloat(l.unit_price) || 0)))}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <button type="button" onClick={() => setLines((prev) => [...prev, emptyLine()])} className="mt-2 text-sm text-navy-900 flex items-center gap-1">
                  <Plus className="w-4 h-4" /> Add line
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelClass}>Discount</label>
                  <div className="flex gap-2">
                    <select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value as 'amount' | 'percent' })} className={`${inputClass} !w-24`} aria-label="Discount type">
                      <option value="amount">TZS</option><option value="percent">%</option>
                    </select>
                    <input type="number" min="0" step="0.01" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value })} className={inputClass} />
                  </div></div>
                <div><label className={labelClass}>Previous balance (TZS)</label>
                  <input type="number" min="0" step="0.01" value={form.previous_balance} onChange={(e) => setForm({ ...form, previous_balance: e.target.value })} className={inputClass} /></div>
                <div><label className={labelClass}>VAT %</label>
                  <input type="number" min="0" max="100" step="0.01" value={form.vat_percent} onChange={(e) => setForm({ ...form, vat_percent: e.target.value })} className={inputClass} /></div>
                <div><label className={labelClass}>Withholding tax %</label>
                  <input type="number" min="0" max="100" step="0.01" value={form.wht_percent} onChange={(e) => setForm({ ...form, wht_percent: e.target.value })} className={inputClass} /></div>
              </div>

              <div className="rounded-lg bg-navy-50/60 p-4 text-sm space-y-1.5">
                <Row label="Subtotal" value={formatTZS(String(calc.subtotal))} />
                {calc.discount > 0 && <Row label="Discount" value={`- ${formatTZS(String(calc.discount))}`} />}
                {calc.vat > 0 && <Row label={`VAT (${parseFloat(form.vat_percent) || 0}%)`} value={formatTZS(String(calc.vat))} />}
                {calc.wht > 0 && <Row label={`Withholding tax (${parseFloat(form.wht_percent) || 0}%)`} value={`- ${formatTZS(String(calc.wht))}`} />}
                {calc.previous > 0 && <Row label="Previous balance" value={formatTZS(String(calc.previous))} />}
                <div className="border-t border-navy-100 pt-2 mt-2"><Row label="Total due" value={formatTZS(String(calc.total))} bold /></div>
              </div>
            </>
          )}

          <div><label className={labelClass}>Amount paid so far (TZS)</label>
            <input type="number" min="0" value={form.amount_paid} onChange={(e) => setForm({ ...form, amount_paid: e.target.value })} className={inputClass} /></div>
          <div><label className={labelClass}>Notes</label>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className={inputClass} /></div>

          {formError && <p className="text-sm text-rose-600">{formError}</p>}
          <Button type="submit" loading={saving} className="w-full">{!saving && (editing ? 'Save changes' : 'Save invoice')}</Button>
        </form>
      </Drawer>

      <ServiceCatalogDrawer open={showCatalog} onClose={() => setShowCatalog(false)} onChanged={loadCatalog} />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this payment record?"
        message="This can't be undone."
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  )
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${bold ? 'font-semibold text-navy-950' : 'text-navy-900'}`}>
      <span>{label}</span><span>{value}</span>
    </div>
  )
}
