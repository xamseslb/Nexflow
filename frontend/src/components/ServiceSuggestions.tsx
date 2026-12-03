import { useState } from 'react'
import type { Lead } from '@/lib/crmTypes'
import { useCommerce, type CatalogProduct } from '@/lib/commerce'
import { serviceSuggestions } from '@/lib/serviceSuggestions'
import { Button } from './ui/button'
import './specialistWork.css'

export function ServiceSuggestions({
  lead,
  projectId,
  demo,
}: {
  lead: Lead
  projectId: string
  demo: boolean
}) {
  const [revision, setRevision] = useState(0)
  const catalog = useCommerce<CatalogProduct[]>(projectId, demo, '/catalog', revision)
  const suggestions = serviceSuggestions(lead.industry, catalog.data || [])
  return (
    <section className="service-suggestions" aria-label="Tjenesteforslag">
      <h3>Mulige behov å avklare</h3>
      <p className="muted">Bransjebaserte forslag · ikke bekreftede kundebehov</p>
      {catalog.error ? (
        <p role="alert">
          Kunne ikke hente tjenestekatalogen.{' '}
          <Button size="sm" variant="ghost" onClick={() => setRevision((v) => v + 1)}>
            Prøv igjen
          </Button>
        </p>
      ) : !catalog.data ? (
        <p role="status">Henter tjenesteforslag …</p>
      ) : !catalog.data.some((p) => p.active) ? (
        <p>Lederen må legge inn tjenester før forslag kan vises.</p>
      ) : !suggestions.length ? (
        <p>Ingen sikre bransjetreff. Avklar kundens behov før du velger tjeneste i kalkulatoren.</p>
      ) : (
        suggestions.map(({ service, benefit, question, basis }) => (
          <article key={service.id}>
            <strong>{service.name}</strong>
            <p>{benefit}</p>
            <details>
              <summary>Spør kunden</summary>
              <p>{question}</p>
              <small>
                Grunnlag: registrert bransje ({basis}) og aktiv tjeneste i katalogen. Ingen ekstern
                AI-analyse.
              </small>
            </details>
          </article>
        ))
      )}
    </section>
  )
}
