import type { Need } from '@/lib/salesGuide'

export const followOn: Record<Need, string> = {
  'Flere henvendelser':
    'Vil dere helst at besøkende ringer, eller at de sender en konkret forespørsel?',
  'Vise frem tjenester': 'Hvilken tjeneste vil dere at nye kunder skal se først?',
  'Flere bookinger': 'Skal kunden velge en ledig tid med én gang, eller sende et ønske til dere?',
  'Synlighet i søk': 'Hva søker folk etter når de trenger dere, og i hvilke områder?',
  'Selge på nett': 'Hvor mange varer vil dere starte med, og hvordan skal de leveres?',
  'Automatisere kundeservice':
    'Hva svarer dere på flere ganger om dagen som dere gjerne skulle brukt mindre tid på?',
}

export const replies = [
  {
    label: 'For dyrt',
    say: 'Er det totalprisen eller det dere må betale hver måned som er utfordringen?',
    action:
      'Sammenlign en mindre pakke og delbetaling. Forklar hva som fortsetter etter siste avdrag.',
  },
  {
    label: 'Har nettside',
    say: 'Hva fungerer bra i dag, og er det noe dere skulle ønske kundene kunne gjøre enklere?',
    action: 'Avklar én konkret forbedring før du foreslår å bytte løsning.',
  },
  {
    label: 'Må tenke',
    say: 'Hva trenger dere å avklare først? Når passer det at jeg ringer tilbake?',
    action: 'Avtal tidspunkt før du registrerer en oppringing.',
  },
  {
    label: 'Send e-post',
    say: 'Hva vil du at jeg skal ta med i e-posten, og hvilken adresse skal jeg bruke?',
    action:
      'Noter adresse og hva du skal sende. Avtal eventuell oppfølging. Ingenting sendes automatisk.',
  },
  {
    label: 'Ikke interessert',
    say: 'Det forstår jeg. Takk for tiden din, og ha en fin dag!',
    action:
      'Avslutt og registrer avslaget. Ber kunden om å slippe flere telefoner, registrer det eksplisitt.',
  },
] as const
