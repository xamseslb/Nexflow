// Viser telefonstatus med både symbol og tekst.
// Et funnet nummer er ikke i seg selv ringetillatelse; den kontrolleres av API-et.

import { CircleCheck, CircleX } from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { leadBrief } from '@/lib/leadBrief'
import './phone-availability.css'

/** Finding a number does not approve it for calling; existing review/blocking rules still apply. */
export function PhoneAvailability({ lead }: { lead: Lead }) {
  const brief = leadBrief(lead)
  const found = Boolean(brief.phone)
  const Icon = found ? CircleCheck : CircleX
  return (
    <span className={`phone-availability ${found ? 'phone-found' : 'phone-missing'}`}>
      <Icon size={15} aria-hidden="true" />
      <span>
        {found ? 'Telefon funnet' : 'Mangler telefon'}
        {found && brief.needsReview && ' · må godkjennes'}
      </span>
    </span>
  )
}
