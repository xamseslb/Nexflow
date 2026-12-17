import { useRef, useState, useId, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronUp,
  CircleCheck,
  Compass,
  Lightbulb,
  MessagesSquare,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '../ui/button'
import type { Lead } from '@/lib/crmTypes'
import {
  commerceMoney,
  createPackageDraft,
  orderNumber,
  useCommerce,
  type CatalogProduct,
  type Order,
} from '@/lib/commerce'
import { leadOpportunity } from '@/lib/leadOpportunity'
import { discountSavings, validDiscount } from '@/lib/discounts'
import type { PaymentMonths } from '@/lib/installments'
import { needs, objections, rankServices, steps, terms, type Need } from '@/lib/salesGuide'
import { PaymentChoices } from './PaymentPlan'
import { PackagePriceSummary } from './PackagePriceSummary'
import { DiscountPicker } from './DiscountPicker'
import './commerce.css'
import './package-builder.css'
import './sales-guide.css'

type Props = { projectId: string; demo: boolean; lead: Lead; disabled: boolean }

// The parent keys this by customer. Minimizing retains answers in memory,
// moving on to another customer unmounts them, even during a call.
export function SalesGuide(props: Props) {
  const [open, setOpen] = useState(false)
  const [started, setStarted] = useState(false)
  const [saved, setSaved] = useState<Order>()
  const id = useId()
  if (saved)
    return (
      <div className="sg-confirm" role="status">
        <CircleCheck size={20} />
        <div>
          <strong>Utkast {orderNumber(saved)} er lagret</strong>
          <p>
            Du finner det under Avtaler. {saved.review_required && 'Venter på lederkontroll.'} Husk
            å registrere samtaleutfallet.
          </p>
        </div>
      </div>
    )
  return (
    <div className="sg-shell">
      <button
        className="sg-toggle"
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setStarted(true)
          setOpen(!open)
        }}
      >
        <Compass size={21} />
        <span>
          {open
            ? 'Minimer salgsveileder'
            : started
              ? 'Fortsett salgsveileder'
              : 'Start salgsveileder'}
        </span>
        {open ? <ChevronUp size={17} /> : <ArrowRight size={17} />}
      </button>
      <div id={id} hidden={!open}>
        {started && <GuideSteps {...props} onSaved={setSaved} />}
      </div>
    </div>
  )
}

function Choice({
  chosen,
  children,
  onClick,
}: {
  chosen: boolean
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className="sg-choice" aria-pressed={chosen} onClick={onClick}>
      <span aria-hidden="true">{chosen && <Check size={13} />}</span>
      <span>{children}</span>
    </button>
  )
}

function Tips() {
  return (
    <div className="sg-help">
      {(
        [
          ['Innvendinger', objections, MessagesSquare],
          ['Ordforklaringer', terms, BookOpen],
        ] as const
      ).map(([title, items, Icon]) => (
        <details key={title}>
          <summary>
            <Icon size={16} />
            {title}
          </summary>
          {items.map(([name, explanation]) => (
            <details key={name}>
              <summary>{name}</summary>
              <p>{explanation}</p>
            </details>
          ))}
        </details>
      ))}
    </div>
  )
}

function GuideSteps({
  lead,
  projectId,
  demo,
  disabled,
  onSaved,
}: Props & { onSaved: (order: Order) => void }) {
  const [step, setStep] = useState(0)
  const [contact, setContact] = useState(lead.contact || '')
  const [today, setToday] = useState('')
  const [cost, setCost] = useState('')
  const [current, setCurrent] = useState('')
  const [answers, setAnswers] = useState<Need[]>([])
  const [other, setOther] = useState('')
  const [selected, setSelected] = useState('')
  const [discount, setDiscount] = useState(0)
  const [reason, setReason] = useState('')
  const [months, setMonths] = useState<PaymentMonths>(1)
  const [authority, setAuthority] = useState('')
  const [email, setEmail] = useState('')
  const [next, setNext] = useState('')
  const [revision, setRevision] = useState(0)
  const catalog = useCommerce<CatalogProduct[]>(projectId, demo, '/catalog', revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  const lock = useRef(false)
  const requestKey = useRef(crypto.randomUUID())
  const heading = useRef<HTMLHeadingElement>(null)
  const ranked = rankServices(catalog.data || [], answers)
  const packages = ranked.filter((r) => r.product.is_package)
  const services = ranked.filter((r) => !r.product.is_package && r.matches.length)
  const visible = packages.filter(({ product: p }) =>
    [p.name, p.description, p.category]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  )
  const chosen = packages.find((s) => s.product.id === selected)
  const product = chosen?.product
  const principal =
    product && validDiscount(discount)
      ? product.price_ore - discountSavings(product.price_ore, discount)
      : 0
  const priceOk = principal >= months && (product?.payment_terms?.includes(months) ?? true)
  const site = leadOpportunity(lead)
  const org = lead.enrichment?.organization_number
  const data = [
    ['Kontaktperson', contact.trim() || 'Ikke oppgitt'],
    ['Dagens løsning', today || 'Uavklart'],
    ['Dagens månedspris', cost ? cost + ' kr' : ''],
    ['Om dagens løsning', current.trim()],
    ['Behov', answers.join(', ')],
    ['Andre ønsker', other.trim()],
    ['Kan ta beslutningen', authority || 'Uavklart'],
    ['E-post', email.trim()],
    ['Neste steg', next.trim()],
  ].filter(([, value]) => value)
  const note = ['Salgsveileder', ...data.map(([label, value]) => label + ' – ' + value)].join('\n')
  const invalidEmail = !!email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const costInvalid = !!cost && !/^\d{1,9}([.,]\d{1,2})?$/.test(cost)
  const problem =
    step === 1 && costInvalid
      ? 'Oppgi kroner med inntil to desimaler.'
      : step === 2 && !answers.length && !other.trim()
        ? 'Velg et behov eller beskriv kundens ønsker.'
        : step === 3 && !product
          ? 'Velg en nettsidepakke for å beregne prisen.'
          : step === 4 && !priceOk
            ? 'Kontroller rabatt og betalingsmåte.'
            : step === 5 && invalidEmail
              ? 'Kontroller e-postadressen.'
              : step === 5 && !authority
                ? 'Velg hvem som kan ta beslutningen.'
                : ''
  function move(index: number) {
    if (busy || index < 0 || index >= steps.length || (index > step && problem)) return
    setError('')
    setStep(index)
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'nearest' })
    })
  }
  // Keep the key across retries. Saving does not authorize a call or change its outcome.
  async function save() {
    if (
      lock.current ||
      disabled ||
      step !== 6 ||
      !product ||
      !priceOk ||
      invalidEmail ||
      costInvalid ||
      !authority ||
      note.length > 4000
    )
      return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const saved = await createPackageDraft(projectId, demo, [lead], {
        customer: lead.id,
        productId: product.id,
        key: requestKey.current,
        discount,
        discountReason: reason,
        paymentMonths: months,
        note,
      })
      onSaved(saved)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre. Prøv igjen.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return (
    <section className="sg-guide" aria-label="Salgsveileder">
      <div className="sg-progress" aria-label={'Steg ' + (step + 1) + ' av 7'}>
        {steps.map(([label], i) => (
          <button
            key={label}
            type="button"
            aria-label={'Steg ' + (i + 1) + ' ' + label}
            aria-current={step === i ? 'step' : undefined}
            disabled={busy || i >= step}
            onClick={() => move(i)}
          >
            {i < step ? <Check size={15} /> : i + 1}
            {i === step && <span>{label}</span>}
          </button>
        ))}
      </div>
      <div className="sg-body">
        <div className="sg-heading">
          <small>
            Steg {step + 1} av 7 · {steps[step][0]}
          </small>
          <h3 tabIndex={-1} ref={heading}>
            {steps[step][1]}
          </h3>
          <p>
            <Lightbulb size={16} />
            {steps[step][2]}
          </p>
        </div>
        {step === 0 && (
          <>
            <div className="sg-facts">
              <strong>{lead.company}</strong>
              <p>
                {[lead.industry, lead.city, org ? 'Org.nr. ' + String(org) : '']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p>{lead.phone}</p>
            </div>
            <label>
              Kontaktperson
              <input
                value={contact}
                maxLength={140}
                autoComplete="off"
                onChange={(e) => setContact(e.target.value)}
                placeholder="Navn på den du snakker med"
              />
            </label>
            <p>Opplysningene blir med i utkastet. Kunderegisteret endres ikke.</p>
          </>
        )}
        {step === 1 && (
          <>
            <p className="sg-facts">
              <strong>{site.label}</strong>
              {site.explanation}
            </p>
            <div className="sg-grid">
              {['Har nettside', 'Ingen nettside', 'Bruker sosiale medier', 'Uavklart'].map((x) => (
                <Choice key={x} chosen={today === x} onClick={() => setToday(x)}>
                  {x}
                </Choice>
              ))}
            </div>
            <label>
              Dagens pris per måned i kroner (valgfritt)
              <input
                inputMode="decimal"
                value={cost}
                maxLength={12}
                onChange={(e) => setCost(e.target.value)}
                placeholder="F.eks. 799"
              />
            </label>
            <label>
              Hva fungerer bra, og hva savner dere?
              <textarea
                rows={2}
                maxLength={600}
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
          </>
        )}
        {step === 2 && (
          <>
            <div className="sg-grid">
              {needs.map(({ label }) => (
                <Choice
                  key={label}
                  chosen={answers.includes(label)}
                  onClick={() =>
                    setAnswers(
                      answers.includes(label)
                        ? answers.filter((a) => a !== label)
                        : [...answers, label],
                    )
                  }
                >
                  {label}
                </Choice>
              ))}
            </div>
            <label>
              Andre ønsker
              <textarea
                rows={2}
                value={other}
                maxLength={600}
                onChange={(e) => setOther(e.target.value)}
                placeholder="Hva er viktigst for kunden?"
              />
            </label>
          </>
        )}
        {step === 3 && (
          <>
            {answers.length > 0 && (
              <ul className="sg-advice">
                {needs
                  .filter((n) => answers.includes(n.label))
                  .map((n) => (
                    <li key={n.label}>{n.advice}</li>
                  ))}
              </ul>
            )}
            {catalog.error ? (
              <div role="alert">
                {catalog.error}{' '}
                <Button variant="outline" type="button" onClick={() => setRevision((v) => v + 1)}>
                  Prøv igjen
                </Button>
              </div>
            ) : !catalog.data ? (
              <p role="status">Henter tjenester …</p>
            ) : !packages.length ? (
              <p>
                Ingen aktive nettsidepakker. Be en leder legge inn en pakke i Tjenester og priser.
              </p>
            ) : (
              <>
                <p>
                  {packages[0].matches.length
                    ? 'Pakkene med flest treff i katalogen vises først.'
                    : 'Ingen tydelige treff i pakketekstene. Avklar innholdet før du velger.'}
                </p>
                {packages.length > 5 && (
                  <label>
                    Søk i pakker
                    <input
                      type="search"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    />
                  </label>
                )}
                <div className="sg-list">
                  {visible.map(({ product: p, matches }) => (
                    <div key={p.id}>
                      <Choice
                        chosen={p.id === selected}
                        onClick={() => {
                          if (selected !== p.id) {
                            setSelected(p.id)
                            setMonths(1)
                            setDiscount(0)
                            setReason('')
                          }
                        }}
                      >
                        <strong>{p.name}</strong>
                        <span>
                          {commerceMoney(p.price_ore)} · {p.price_includes_vat ? 'inkl.' : 'ekskl.'}{' '}
                          mva.
                        </span>
                        <span>
                          Vedlikehold {commerceMoney(p.maintenance_price_ore || 0)} / mnd.
                        </span>
                        {!!matches.length && <small>Mulig treff · {matches.join(' · ')}</small>}
                      </Choice>
                      {p.description && (
                        <details>
                          <summary>Om {p.name}</summary>
                          <p>{p.description}</p>
                        </details>
                      )}
                    </div>
                  ))}
                  {!visible.length && <p>Ingen treff. Endre søket for å se flere pakker.</p>}
                </div>
                {product && (
                  <p>
                    Valgt pakke · <strong>{product.name}</strong>
                  </p>
                )}
              </>
            )}
            {!!services.length && (
              <div className="sg-facts">
                <strong>Andre tjenester å avklare</strong>
                {services.map(({ product: p, matches }) => (
                  <p key={p.id}>
                    {p.name} · {matches.join(', ')}
                  </p>
                ))}
                <p>
                  Disse er utenfor pakkeprisen. Noter eventuelle ønsker for spesialistoppfølging.
                </p>
              </div>
            )}
          </>
        )}
        {step === 4 && product && (
          <div className="package-builder sg-payment">
            <strong>
              {product.name} · {commerceMoney(product.price_ore)}{' '}
              {product.price_includes_vat ? 'inkl.' : 'ekskl.'} mva.
            </strong>
            <DiscountPicker
              compact
              price={product.price_ore}
              percent={discount}
              reason={reason}
              disabled={busy}
              onChange={(value, text) => {
                setDiscount(value)
                setReason(text)
              }}
            />
            <PaymentChoices
              compact
              principal={principal}
              monthly={product.maintenance_price_ore || 0}
              terms={product.payment_terms}
              value={months}
              disabled={busy || !validDiscount(discount)}
              onChange={setMonths}
            />
          </div>
        )}
        {step === 5 && (
          <>
            <strong>Kan kontaktpersonen ta beslutningen?</strong>
            <div className="sg-grid">
              {['Ja', 'Nei', 'Uavklart'].map((x) => (
                <Choice key={x} chosen={authority === x} onClick={() => setAuthority(x)}>
                  {x}
                </Choice>
              ))}
            </div>
            {authority && authority !== 'Ja' && (
              <p className="sg-facts">
                Avklar hvem som skal godkjenne og når du kan ringe tilbake. Utkastet er ikke
                bindende.
              </p>
            )}
            <label>
              E-postadresse (valgfritt)
              <input
                type="email"
                autoComplete="off"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="navn@bedrift.no"
              />
            </label>
            <label>
              Neste steg og avklaringer
              <textarea
                rows={3}
                value={next}
                maxLength={1000}
                onChange={(e) => setNext(e.target.value)}
                placeholder="Hvem tar beslutningen, og hva skal følges opp?"
              />
            </label>
            <p>
              Ingen e-post sendes. Planlegg eventuell oppringing i samtaleutfallet eller under
              Oppfølging.
            </p>
          </>
        )}
        {step === 6 && product && (
          <>
            <div className="sg-facts">
              <strong>{lead.company}</strong>
              <dl>
                {data.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <PackagePriceSummary
              product={product}
              principal={principal}
              months={months}
              discount={discount}
              valid={priceOk}
            />
            {discount > 0 && reason && <p>Rabattgrunn · {reason}</p>}
            <p>
              Lagres som utkast under Avtaler. Leder må gjennomgå bestillingen. Kunden får ingen
              melding, og salget bekreftes ikke.
            </p>
            {disabled && (
              <p role="alert">Lagring er midlertidig utilgjengelig. Sjekk tilkoblingen.</p>
            )}
          </>
        )}
        <Tips />
        {problem && <p role="status">{problem}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="sg-footer">
          {step > 0 && (
            <Button
              type="button"
              aria-label="Forrige steg"
              variant="outline"
              disabled={busy}
              onClick={() => move(step - 1)}
            >
              <ArrowLeft size={18} />
            </Button>
          )}
          {step === 1 && !today && !cost && !current && (
            <Button type="button" variant="ghost" onClick={() => move(2)}>
              Hopp over
            </Button>
          )}
          {step === 6 ? (
            <Button type="button" disabled={busy || disabled || !priceOk} onClick={save}>
              <ShieldCheck size={18} />
              {busy ? 'Lagrer …' : 'Lagre til lederkontroll'}
            </Button>
          ) : (
            <Button type="button" disabled={!!problem} onClick={() => move(step + 1)}>
              {step === 5 ? 'Se oppsummering' : 'Neste steg'}
              <ArrowRight size={16} />
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
