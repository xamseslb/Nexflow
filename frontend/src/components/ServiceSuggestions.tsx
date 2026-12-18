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
      <p className="muted">Forslag basert på bransjen og tjenestekatalogen.</p>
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
        <p>Ingen sikre bransjetreff. Avklar kundens behov før du velger nettsidepakke.</p>
      ) : (
        suggestions.map(({ title, question, tip, benefit, services }) => (
          <article key={title}>
            <strong>{title}</strong>
            <p>«{question}»</p>
            {tip && <small>{tip}</small>}
            <details>
              <summary>Se aktuelle tjenester ({services.length})</summary>
              <p>{benefit}</p>
              <ul>
                {services.map((service) => (
                  <li key={service.id}>
                    <strong>{service.name}</strong>
                    {service.description?.trim() && <p>{service.description}</p>}
                  </li>
                ))}
              </ul>
            </details>
          </article>
        ))
      )}
    </section>
  )
}
