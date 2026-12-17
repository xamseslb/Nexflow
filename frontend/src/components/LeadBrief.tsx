// Kompakt telefon- og bedriftsoppsummering før samtalen.
// Datatolkning er samlet i lib/leadBrief.ts så visningene bruker samme regler.

import { Phone } from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { leadBrief } from '@/lib/leadBrief'
import './lead-brief.css'
import { PhoneAvailability } from './PhoneAvailability'
import { ServiceSuggestions } from './ServiceSuggestions'
import { leadOpportunity } from '@/lib/leadOpportunity'
import { WebsiteReview } from './WebsiteReview'

/** The same pre-call scan appears on a lead, in a call queue and in the customer profile. */
export function LeadBrief({
  lead,
  projectId,
  demo = false,
  ringMode = false,
}: {
  lead: Lead
  projectId?: string
  demo?: boolean
  ringMode?: boolean
}) {
  const brief = leadBrief(lead)
  const opportunity = leadOpportunity(lead)
  return (
    <section className="lead-brief" aria-label="Kort samtalegrunnlag">
      <div className="lead-brief-phone">
        <Phone size={18} aria-hidden="true" />
        <div>
          <strong>{brief.phone || 'Ingen telefon funnet'}</strong>
          <PhoneAvailability lead={lead} />
          {(brief.phone || lead.contact?.trim()) && (
            <p className="lead-brief-identity">{brief.identity}</p>
          )}
        </div>
        {brief.source && (
          <a href={brief.source} target="_blank" rel="noreferrer">
            Kilde
          </a>
        )}
      </div>
      <div className="lead-brief-summary">
        <h3>Kort fortalt</h3>
        {brief.context && <p className="lead-brief-context">{brief.context}</p>}
        <p>{brief.summary || (!brief.context ? 'Ingen flere opplysninger funnet.' : '')}</p>
        {lead.status === 'callback' &&
          lead.callback_at &&
          Number.isFinite(Date.parse(lead.callback_at)) && (
            <p className="lead-brief-callback">
              Ring tilbake{' '}
              {new Date(lead.callback_at).toLocaleString('nb-NO', {
                dateStyle: 'short',
                timeStyle: 'short',
                timeZone: 'Europe/Oslo',
              })}
            </p>
          )}
        {brief.fullSummary && brief.fullSummary !== brief.summary && (
          <details>
            <summary>Les hele sammendraget</summary>
            <p>{brief.fullSummary}</p>
          </details>
        )}
      </div>
      {lead.kind === 'b2b' && ringMode && <WebsiteReview lead={lead} demo={demo} />}
      {lead.kind === 'b2b' && !ringMode && (
        <div className="lead-brief-summary" aria-label="Salgsmulighet">
          <h3>Salgsmulighet · {opportunity.label}</h3>
          <p>
            <strong>{opportunity.focus}</strong>
          </p>
          <p>{opportunity.explanation}</p>
          <details>
            <summary>Grunnlag for vurderingen</summary>
            <p>
              Foreløpig regelbasert gruppering fra lagrede nettsideopplysninger. Salgsvanskelighet
              og kundens behov er ikke bekreftet. Bransjeforslagene nedenfor er spørsmål å avklare.
            </p>
          </details>
        </div>
      )}
      {projectId &&
        (ringMode ? (
          <details>
            <summary>Bransjeforslag</summary>
            <ServiceSuggestions key={lead.id} lead={lead} projectId={projectId} demo={demo} />
          </details>
        ) : (
          <ServiceSuggestions key={lead.id} lead={lead} projectId={projectId} demo={demo} />
        ))}
    </section>
  )
}
