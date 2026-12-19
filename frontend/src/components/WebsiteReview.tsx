import { RefreshControl } from './SiteRefresh'
import { useState, useRef, useEffect } from 'react'
import { Globe, Monitor, Smartphone, ExternalLink } from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { assessment, signs, type View } from '@/lib/siteReview'
import './website-review.css'

// Fictional reference that can be checked without contacting any company.
const demoPage = `<!doctype html><html lang="no"><meta name="viewport" content="width=device-width"><style>
body{margin:0;color:#f5f0dd;background:#26413b;font:22px system-ui}nav,main{padding:5vw 7vw}nav{display:flex;align-items:center;justify-content:space-between}a{background:#e7b977;color:#19352d;padding:14px 20px;border-radius:24px}h1{font:7vw/1.05 Georgia;max-width:10em;margin:12vh 0 30px}main{background:linear-gradient(121deg,#335e52,#162c27);min-height:90vh}p{max-width:470px;line-height:1.5}
@media(max-width:600px){nav{padding:28px}h1{font-size:56px}a{position:absolute;top:950px}p{font-size:18px}}
</style><nav>Fjord &amp; Form<a href="#kontakt">Kontakt oss</a></nav><main><h1>Rom for nye perspektiver.</h1><p>Vi tegner boliger og arbeidsplasser med utgangspunkt i landskapet rundt oss.</p></main></html>`

const peerDemoPage = `<!doctype html><html lang="no"><style>
body{margin:0;color:#26344b;background:#f4ede1;font:20px system-ui}nav{display:flex;justify-content:space-between;align-items:center;padding:5vw}main{padding:5vw}h1{font:7vw Georgia;max-width:10em}a{background:#264497;color:white;padding:14px;border-radius:6px}p{max-width:530px;line-height:1.6}
@media(max-width:600px){h1{font-size:50px}nav{font-size:16px}}
</style><nav>Studio Bjørk<a href="#kontakt">Kontakt oss</a></nav><main><h1>Et hjem med plass til livet.</h1><p>Se våre prosjekter i Bergen og fortell oss om ditt neste byggeprosjekt.</p></main></html>`
export function Preview({
  url,
  demo,
  view,
  competitor = false,
}: {
  url?: string
  demo: boolean
  view: View
  competitor?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect.width))
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  const [width, height] = view === 'mobile' ? [390, 844] : [1366, 768]
  const scale = Math.min(1, size / width)
  return (
    <div className="site-frame" ref={ref} style={{ height: Math.ceil(scale * height) }}>
      {size > 0 && (
        <iframe
          key={view}
          title={'Forhåndsvisning ' + (view === 'mobile' ? 'mobil' : 'PC')}
          sandbox=""
          referrerPolicy="no-referrer"
          tabIndex={-1}
          src={demo ? undefined : url}
          srcDoc={demo ? (competitor ? peerDemoPage : demoPage) : undefined}
          style={{ width, height, transform: 'scale(' + scale + ')' }}
        />
      )}
    </div>
  )
}
export function WebsiteReview({ lead, demo }: { lead: Lead; demo: boolean }) {
  const { review, url, note, checked } = assessment(lead)
  const [view, setView] = useState<View>('mobile')
  const enlarged = useRef<HTMLDialogElement>(null)
  const [zoom, setZoom] = useState(false)
  const [show, setShow] = useState(false)
  const layout = review?.layout?.[view]
  return (
    <section className="site-check" aria-label="Nettsidesjekk">
      <h3>
        <Globe size={16} />
        Nettsidesjekk
      </h3>
      <small>
        {demo ? 'Fiktivt eksempel' : checked ? 'Sjekket ' + checked : 'Ingen sjekkdato'}
        {review
          ? ' · ' +
            review.pages +
            (review.pages === 1 ? ' side' : ' sider') +
            (review.partial ? ' · delvis sjekket' : '')
          : ''}
      </small>
      <RefreshControl />
      {note && <p>{note}</p>}
      {review && (
        <details>
          <summary>Kontakt og booking</summary>
          {Object.entries(signs).map(([key, label]) => (
            <div className="site-evidence" key={key}>
              <span>{label}</span>
              <strong>{review[key as keyof typeof signs] ? 'Funnet' : 'Ikke sett'}</strong>
            </div>
          ))}
          <p>
            Gjelder kun lest HTML. Funksjoner kan lastes inn senere. Skjema og bestilling er ikke
            forsøkt.
          </p>
        </details>
      )}
      {(url || review) && (
        <>
          <div className="site-tabs">
            <button
              type="button"
              aria-pressed={view === 'mobile'}
              onClick={() => setView('mobile')}
            >
              <Smartphone size={14} />
              Mobil
            </button>
            <button
              type="button"
              aria-pressed={view === 'desktop'}
              onClick={() => setView('desktop')}
            >
              <Monitor size={14} />
              PC
            </button>
          </div>
          {layout ? (
            <div aria-live="polite" className="site-metrics">
              <strong>
                {layout.contact
                  ? 'Kontakt eller bestilling synlig øverst'
                  : 'Kontakt eller bestilling ikke sett øverst'}
              </strong>
              <span>
                {layout.overflow ? 'Innhold går utenfor skjermen' : 'Ingen sideveis rulling målt'}
              </span>
              <span>
                {layout.small ? 'Liten brødtekst oppdaget' : 'Ingen liten brødtekst oppdaget'}
              </span>
              <small>
                Statisk forside · {view === 'mobile' ? '390 × 844' : '1366 × 768'} · uten skript og
                bilder. Kontroller funnene.
              </small>
            </div>
          ) : (
            <p>
              {review?.layout_status === 'unavailable'
                ? 'Kunne ikke måle utseendet sikkert. Åpne forhåndsvisningen og sjekk tekst og kontaktknapper.'
                : 'Layout ikke målt. Se etter lesbar tekst og en tydelig vei til kontakt.'}
            </p>
          )}
          {(url || demo) && (
            <>
              <button
                className="site-open"
                type="button"
                aria-expanded={show}
                onClick={() => setShow(!show)}
              >
                {show ? 'Lukk forhåndsvisning' : 'Se nettsiden'}
              </button>
              {show && (
                <>
                  <Preview view={view} url={url} demo={demo} />
                  <button
                    type="button"
                    className="site-open"
                    onClick={() => {
                      setZoom(true)
                      enlarged.current?.showModal()
                    }}
                  >
                    Forstørr visningen
                  </button>
                  <dialog
                    ref={enlarged}
                    className="site-dialog"
                    aria-label="Stor forhåndsvisning"
                    onClose={() => setZoom(false)}
                  >
                    <header>
                      <strong>
                        {view === 'desktop' ? 'PC' : 'Mobil'} ·{' '}
                        {demo ? 'Fiktivt eksempel' : 'Uten skript'}
                      </strong>
                      <button
                        type="button"
                        className="site-open"
                        onClick={() => enlarged.current?.close()}
                      >
                        Lukk
                      </button>
                    </header>
                    {zoom && (
                      <div style={{ maxWidth: view === 'desktop' ? 1366 : 390, margin: 'auto' }}>
                        <Preview view={view} url={url} demo={demo} />
                      </div>
                    )}
                  </dialog>
                  <p>Finner du raskt ut hva de tilbyr og hvordan du kan ta kontakt?</p>
                  {!demo && (
                    <small>
                      Beskyttet visning uten skript. Noen nettsteder blokkerer visningen eller ser
                      annerledes ut. Åpne originalen for å prøve funksjoner.
                    </small>
                  )}
                </>
              )}
              {url && !demo && (
                <a href={url} target="_blank" rel="noreferrer noopener">
                  {new URL(url).hostname}
                  <ExternalLink size={13} />
                </a>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
