// Kompakt telefon- og bedriftsoppsummering før samtalen.
// Datatolkning er samlet i lib/leadBrief.ts så visningene bruker samme regler.

import { Phone } from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { leadBrief } from '@/lib/leadBrief'
import './lead-brief.css'
import { PhoneAvailability } from './PhoneAvailability'
import { ServiceSuggestions } from './ServiceSuggestions'

/** The same pre-call scan appears on a lead, in a call queue and in the customer profile. */
export function LeadBrief({
  lead,
  projectId,
  demo = false,
}: {
  lead: Lead
  projectId?: string
  demo?: boolean
}) {
  const brief = leadBrief(lead)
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
      {projectId && (
        <ServiceSuggestions key={lead.id} lead={lead} projectId={projectId} demo={demo} />
      )}
    </section>
  )
}
