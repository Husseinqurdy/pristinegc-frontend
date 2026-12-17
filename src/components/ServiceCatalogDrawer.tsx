import { useEffect, useState } from 'react'
import { Plus, Trash2, Loader2, Check } from 'lucide-react'
import Drawer from './Drawer'
import Button from './Button'
import { inputClass, labelClass } from '../styles/form'
import { serviceItemsApi, serviceSettingsApi, type ServiceItem } from '../api/finance'
import { apiErrorMessage } from '../api/client'

/** The accountant's own list of services (name + usual price) and default VAT / WHT. */
export default function ServiceCatalogDrawer({
  open, onClose, onChanged,
}: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const [items, setItems] = useState<ServiceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [vat, setVat] = useState('0')
  const [wht, setWht] = useState('0')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [savedTax, setSavedTax] = useState(false)

  async function load() {
    setLoading(true)
    const [list, settings] = await Promise.all([serviceItemsApi.list(), serviceSettingsApi.get()])
    setItems(list)
    setVat(String(parseFloat(settings.default_vat_percent)))
    setWht(String(parseFloat(settings.default_wht_percent)))
    setLoading(false)
  }

  useEffect(() => { if (open) { setError(''); load() } }, [open])

  async function addItem() {
    if (!name.trim()) { setError('Enter a service name.'); return }
    setBusy(true); setError('')
    try {
      await serviceItemsApi.create({ name: name.trim(), default_price: price || '0' })
      setName(''); setPrice('')
      await load(); onChanged()
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not add the service.'))
    } finally { setBusy(false) }
  }

  async function savePrice(item: ServiceItem, value: string) {
    if (value === item.default_price) return
    try {
      await serviceItemsApi.update(item.id, { default_price: value || '0' })
      onChanged()
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not update the price.'))
      load()
    }
  }

  async function removeItem(item: ServiceItem) {
    await serviceItemsApi.remove(item.id)
    setItems((prev) => prev.filter((x) => x.id !== item.id))
    onChanged()
  }

  async function saveTax() {
    setBusy(true); setError('')
    try {
      await serviceSettingsApi.update({ default_vat_percent: vat || '0', default_wht_percent: wht || '0' })
      setSavedTax(true); setTimeout(() => setSavedTax(false), 2500)
      onChanged()
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not save the tax defaults.'))
    } finally { setBusy(false) }
  }

  return (
    <Drawer open={open} onClose={onClose} title="My services & tax defaults">
      <div className="space-y-6">
        {error && <p className="text-sm text-rose-600">{error}</p>}

        <section>
          <h4 className="text-sm font-medium text-navy-950 mb-1">Default tax on new invoices</h4>
          <p className="text-xs text-slate-ink mb-3">Pre-filled on every new invoice. You can change them per invoice. Confirm the right rates for your clients.</p>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelClass}>VAT %</label>
              <input type="number" min="0" max="100" step="0.01" value={vat} onChange={(e) => setVat(e.target.value)} className={inputClass} /></div>
            <div><label className={labelClass}>Withholding tax %</label>
              <input type="number" min="0" max="100" step="0.01" value={wht} onChange={(e) => setWht(e.target.value)} className={inputClass} /></div>
          </div>
          <Button type="button" variant="secondary" onClick={saveTax} loading={busy} className="mt-3" icon={savedTax ? <Check className="w-4 h-4" /> : undefined}>
            {savedTax ? 'Saved' : 'Save tax defaults'}
          </Button>
        </section>

        <section>
          <h4 className="text-sm font-medium text-navy-950 mb-3">Services you offer</h4>
          {loading ? (
            <div className="flex justify-center py-6 text-slate-ink"><Loader2 className="w-5 h-5 animate-spin" /></div>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-ink mb-3">No services yet. Add your first one below, for example "Monthly bookkeeping".</p>
          ) : (
            <ul className="space-y-2 mb-4">
              {items.map((it) => (
                <li key={it.id} className="flex items-center gap-2">
                  <span className="flex-1 text-sm text-navy-950 truncate">{it.name}</span>
                  <input
                    type="number" min="0" defaultValue={it.default_price} aria-label={`Price for ${it.name}`}
                    onBlur={(e) => savePrice(it, e.target.value)} className={`${inputClass} !w-32 text-right`}
                  />
                  <button type="button" onClick={() => removeItem(it)} className="text-slate-ink hover:text-rose-600 p-1" title="Delete service">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Service name" className={inputClass} />
            <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price" className={`${inputClass} !w-32`} />
          </div>
          <Button type="button" onClick={addItem} loading={busy} icon={<Plus className="w-4 h-4" />} className="mt-3">Add service</Button>
        </section>
      </div>
    </Drawer>
  )
}
