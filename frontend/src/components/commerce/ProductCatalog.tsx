// Lederens pakker og priser brukes i selgerens bestillingsutkast.
// API-et håndhever redigeringstilgang; eksisterende ordre beholder lagrede priser.

import { useState, type FormEvent } from 'react'
import { ChevronRight, Package, Pencil, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import {
  billingLabels,
  commerceMoney,
  commerceRequest,
  useCommerce,
  type CatalogProduct,
  type CommerceProps,
} from '@/lib/commerce'
import { CommerceEmpty, CommerceError, CommerceLoading } from './shared'
import './commerce.css'
import { installmentPlan } from '@/lib/installments'

export function ProductCatalog({
  projectId,
  role,
  demo,
  onChanged,
}: CommerceProps & { onChanged?: () => void }) {
  const [revision, setRevision] = useState(0)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [editing, setEditing] = useState<CatalogProduct | 'new' | null>(null)
  const result = useCommerce<CatalogProduct[]>(projectId, demo, '/catalog', revision)
  const canManage = ['leader', 'admin'].includes(role)
  const products = result.data || []
  const visible = products.filter(
    (product) =>
      (includeInactive || product.active) &&
      (!category || product.category === category) &&
      `${product.name} ${product.sku} ${product.description}`
        .toLocaleLowerCase('nb-NO')
        .includes(query.toLocaleLowerCase('nb-NO')),
  )

  return (
    <section
      className="commerce-workspace crm-commerce crm-catalog"
      aria-label="Tjenester og priser"
    >
      <div className="commerce-heading">
        <div>
          <h2>Tjenester og priser</h2>
          <p>Lederen bestemmer pakkepris, fast vedlikehold og tilgjengelige betalingsmåter.</p>
        </div>
        {canManage && (
          <Button onClick={() => setEditing('new')}>
            <Plus />
            Ny tjeneste
          </Button>
        )}
      </div>
      <div className="commerce-toolbar">
        <label className="commerce-search">
          <Search />
          <input
            aria-label="Søk tjeneste eller varenummer"
            placeholder="Søk tjeneste eller varenummer …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Tjenestekategori"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Alle kategorier</option>
          {[...new Set(products.map((p) => p.category).filter(Boolean))].sort().map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        {canManage && (
          <label className="commerce-muted">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
            />{' '}
            Vis inaktive
          </label>
        )}
      </div>
      {result.error ? (
        <CommerceError message={result.error} retry={() => setRevision((v) => v + 1)} />
      ) : !result.data ? (
        <CommerceLoading />
      ) : !visible.length ? (
        <CommerceEmpty
          title={
            products.length ? 'Ingen tjenester i utvalget' : 'Ingen tjenester eller pakker ennå'
          }
        >
          {products.length
            ? 'Prøv et annet søkeord eller endre kategori.'
            : canManage
              ? 'Legg inn en nettsidepakke med totalpris, vedlikehold og forklaring.'
              : 'En administrator må legge til tjenester i prosjektet.'}
        </CommerceEmpty>
      ) : (
        <div className="commerce-products">
          {visible.map((product) => (
            <details className="commerce-product" key={product.id}>
              <summary>
                <div className="commerce-product-main">
                  <ChevronRight />
                  <div>
                    <h3>
                      {product.name}{' '}
                      {!product.active && <span className="commerce-status">Inaktiv</span>}
                    </h3>
                    <p>{product.description || product.category || 'Ingen tjenestebeskrivelse'}</p>
                  </div>
                </div>
                <div className="commerce-product-price">
                  {commerceMoney(product.price_ore)}
                  <small>
                    {billingLabels[product.billing_interval]} ·{' '}
                    {product.price_includes_vat ? 'inkl.' : 'ekskl.'} mva.
                  </small>
                </div>
              </summary>
              <div className="commerce-product-detail">
                <dl className="commerce-detail-facts">
                  <div>
                    <dt>Varenummer</dt>
                    <dd>{product.sku || 'Ikke angitt'}</dd>
                  </div>
                  <div>
                    <dt>Kategori</dt>
                    <dd>{product.category || 'Ikke angitt'}</dd>
                  </div>
                  <div>
                    <dt>Prisversjon</dt>
                    <dd>{product.rule_version}</dd>
                  </div>
                </dl>
                {product.is_package && (
                  <div className="package-catalog-terms">
                    <p>
                      Fast vedlikehold:{' '}
                      <strong>{commerceMoney(product.maintenance_price_ore || 0)} / mnd.</strong>
                    </p>
                    <p>
                      Betaling:{' '}
                      {(product.payment_terms || [1, 6, 12, 24])
                        .map((months) =>
                          months === 1
                            ? `Fullt: ${commerceMoney(product.price_ore)}`
                            : `${months} mnd.: ${commerceMoney(installmentPlan(product.price_ore, months).regular + (product.maintenance_price_ore || 0))} / mnd. inkl. vedlikehold`,
                        )
                        .join(' · ')}
                    </p>
                  </div>
                )}
                {canManage && (
                  <>
                    <p className="commerce-note">
                      Selgerandel {product.seller_bps / 100} % · Hub-andel {product.hub_bps / 100}{' '}
                      %. Opprettede ordre beholder sin lagrede pris.
                    </p>
                    <Button variant="outline" size="sm" onClick={() => setEditing(product)}>
                      <Pencil />
                      Rediger tjeneste
                    </Button>
                  </>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
      <p className="commerce-note" style={{ marginTop: 16 }}>
        <Package size={13} style={{ display: 'inline', marginRight: 6 }} />
        Pris, avgiftsgrunnlag og betalingsintervall følger hver tjeneste. Engangsbeløp og abonnement
        summeres hver for seg.
      </p>
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={editing === 'new' ? 'Ny tjeneste' : 'Rediger tjeneste'}
        description="Endringer gjelder nye ordre og salg. Tidligere registreringer beholder sitt prisgrunnlag."
      >
        {editing && (
          <ProductForm
            key={editing === 'new' ? 'new' : editing.id}
            product={editing === 'new' ? null : editing}
            projectId={projectId}
            demo={demo}
            onSaved={() => {
              setRevision((v) => v + 1)
              setEditing(null)
              onChanged?.()
            }}
          />
        )}
      </Dialog>
    </section>
  )
}

function ProductForm({
  product,
  projectId,
  demo,
  onSaved,
}: {
  product: CatalogProduct | null
  projectId: string
  demo: boolean
  onSaved: () => void
}) {
  const [isPackage, setIsPackage] = useState(product ? !!product.is_package : true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const price = Number(String(data.get('price')).replace(',', '.'))
    const seller = Number(String(data.get('seller')).replace(',', '.'))
    const hub = Number(String(data.get('hub')).replace(',', '.'))
    if (
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isFinite(seller + hub) ||
      seller + hub > 100
    ) {
      setError('Angi en positiv pris. Selgerandel og Hub-andel kan til sammen være høyst 100 %.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await commerceRequest(projectId, demo, `/catalog${product ? '/' + product.id : ''}`, {
        method: product ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: String(data.get('name')).trim(),
          sku: String(data.get('sku')).trim(),
          category: String(data.get('category')).trim(),
          description: String(data.get('description')).trim(),
          price_ore: Math.round(price * 100),
          price_includes_vat: data.get('vat') === 'inclusive',
          billing_interval: isPackage ? 'one_time' : data.get('billing'),
          is_package: isPackage,
          maintenance_price_ore: isPackage ? Math.round(Number(data.get('maintenance')) * 100) : 0,
          payment_terms: isPackage ? [1, ...data.getAll('term').map(Number)] : [1, 6, 12, 24],
          active: data.get('active') === 'on',
          seller_bps: Math.round(seller * 100),
          hub_bps: Math.round(hub * 100),
          ...(product ? { expected_version: product.rule_version } : {}),
        }),
      })
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre produktet.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="commerce-form crm-commerce-form crm-product-form" onSubmit={save}>
      <label>
        Type
        <select
          aria-label="Type"
          value={isPackage ? 'package' : 'service'}
          onChange={(event) => setIsPackage(event.target.value === 'package')}
        >
          <option value="package">Nettsidepakke med vedlikehold</option>
          <option value="service">Enkelttjeneste</option>
        </select>
      </label>
      <label>
        Tjenestenavn
        <input name="name" defaultValue={product?.name} required maxLength={200} autoFocus />
      </label>
      <div className="commerce-form-grid">
        <label>
          Varenummer
          <input name="sku" defaultValue={product?.sku} maxLength={80} />
        </label>
        <label>
          Kategori
          <input name="category" defaultValue={product?.category} maxLength={100} />
        </label>
      </div>
      <label>
        Beskrivelse
        <textarea name="description" defaultValue={product?.description} maxLength={4000} />
      </label>
      <div className="commerce-form-grid">
        <label>
          {isPackage ? 'Nettsidens totalpris i kroner' : 'Pris i kroner'}
          <input
            name="price"
            type="number"
            step="0.01"
            min="0.01"
            max="10000000"
            defaultValue={product ? product.price_ore / 100 : ''}
            required
          />
        </label>
        {isPackage ? (
          <label>
            Fast vedlikehold per måned i kroner
            <input
              name="maintenance"
              type="number"
              min="0"
              max="10000000"
              step="0.01"
              required
              defaultValue={(product?.maintenance_price_ore || 0) / 100}
            />
          </label>
        ) : (
          <label>
            Betalingsintervall
            <select name="billing" defaultValue={product?.billing_interval || 'one_time'}>
              {Object.entries(billingLabels).map(([key, name]) => (
                <option value={key} key={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {isPackage && (
        <fieldset className="package-admin-terms">
          <legend>Betalingsmåter selgeren kan tilby</legend>
          <p>
            Full betaling er alltid tilgjengelig. Systemet deler nettsideprisen uten påslag;
            vedlikehold kommer i tillegg hver måned.
          </p>
          {[6, 12, 24].map((months) => (
            <label key={months}>
              <input
                type="checkbox"
                name="term"
                value={months}
                defaultChecked={(product?.payment_terms || [1, 6, 12, 24]).includes(months)}
              />
              {months} måneder
            </label>
          ))}
        </fieldset>
      )}
      <label>
        Avgiftsgrunnlag
        <select
          name="vat"
          defaultValue={product?.price_includes_vat === false ? 'exclusive' : 'inclusive'}
        >
          <option value="inclusive">Prisen inkluderer mva.</option>
          <option value="exclusive">Prisen er ekskl. mva.</option>
        </select>
      </label>
      <div className="commerce-form-grid">
        <label>
          Selgerandel (%)
          <input
            name="seller"
            type="number"
            step="0.01"
            min="0"
            max="100"
            required
            defaultValue={(product?.seller_bps || 0) / 100}
          />
        </label>
        <label>
          Hub-andel (%)
          <input
            name="hub"
            type="number"
            step="0.01"
            min="0"
            max="100"
            required
            defaultValue={(product?.hub_bps || 0) / 100}
          />
        </label>
      </div>
      <label style={{ display: 'flex', alignItems: 'center' }}>
        <input type="checkbox" name="active" defaultChecked={product?.active ?? true} />
        Tilgjengelig for nye ordre
      </label>
      {error && <CommerceError message={error} />}
      <div className="commerce-form-actions">
        <small className="commerce-muted">
          {demo ? 'Lagres bare i demonstrasjonen.' : 'Lagres for dette prosjektet.'}
        </small>
        <Button disabled={busy}>{busy ? 'Lagrer …' : 'Lagre tjeneste'}</Button>
      </div>
    </form>
  )
}
