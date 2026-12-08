import { useState } from 'react'
import { Button } from '../ui/button'
import './needs-analysis.css'

const questions = [
  {
    key: 'goal',
    title: 'Hva vil kunden oppnå?',
    options: [
      'Flere henvendelser',
      'Flere bookinger',
      'Presentere bedriften',
      'Selge på nett',
      'Annet / må avklares',
    ],
  },
  {
    key: 'scope',
    title: 'Hva trenger nettsiden?',
    options: [
      'En enkel presentasjonsside',
      'Flere sider med tjenester',
      'Nettbutikk',
      'Usikker – trenger rådgivning',
    ],
  },
  {
    key: 'features',
    title: 'Hvilken funksjon er viktigst?',
    options: [
      'Kontaktskjema',
      'Booking',
      'Chat / kundeservice',
      'Integrasjon med eksisterende system',
      'Kun informasjon foreløpig',
    ],
  },
  {
    key: 'content',
    title: 'Har kunden innhold klart?',
    options: [
      'Logo, tekst og bilder er klare',
      'Noe er klart',
      'Trenger hjelp med innhold',
      'Må avklares',
    ],
  },
] as const

export type NeedsAnswers = Partial<Record<(typeof questions)[number]['key'], string>>
export function needsSummary(answers: NeedsAnswers) {
  const lines = questions.filter((q) => answers[q.key]).map((q) => `${q.title} ${answers[q.key]}`)
  return lines.length ? `Behovsanalyse (oppgitt i samtalen):\n${lines.join('\n')}` : ''
}

/** Guided discovery supports the existing price catalog; it never invents a price or scope. */
export function NeedsAnalysis({
  value,
  onChange,
}: {
  value: NeedsAnswers
  onChange: (value: NeedsAnswers) => void
}) {
  const [step, setStep] = useState(0)
  const question = questions[step]
  const answered = questions.filter((q) => value[q.key]).length
  return (
    <details className="builder-panel needs-analysis">
      <summary>
        <strong>Behovsanalyse</strong>
        <span>
          {answered
            ? `${answered} av ${questions.length} avklart`
            : 'Valgfritt · avklar før du velger pakke'}
        </span>
      </summary>
      <div className="needs-steps" role="group" aria-label="Steg i behovsanalysen">
        {questions.map((q, i) => (
          <button
            type="button"
            key={q.key}
            aria-label={`Behovsanalyse steg ${i + 1}`}
            aria-pressed={step === i}
            onClick={() => setStep(i)}
          >
            {i + 1}
            {value[q.key] ? ' ✓' : ''}
          </button>
        ))}
      </div>
      <fieldset>
        <legend>{question.title}</legend>
        <div className="needs-options">
          {question.options.map((answer) => (
            <button
              type="button"
              key={answer}
              aria-pressed={value[question.key] === answer}
              onClick={() => onChange({ ...value, [question.key]: answer })}
            >
              {answer}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="activity-actions">
        <Button
          type="button"
          variant="outline"
          disabled={step === 0}
          onClick={() => setStep(step - 1)}
        >
          Forrige spørsmål
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={step === questions.length - 1}
          onClick={() => setStep(step + 1)}
        >
          Neste spørsmål
        </Button>
      </div>
      {answered > 0 && (
        <div className="needs-summary">
          <h4>Kundens behov</h4>
          <ul>
            {questions
              .filter((q) => value[q.key])
              .map((q) => (
                <li key={q.key}>{value[q.key]}</li>
              ))}
          </ul>
          <p>
            Velg en pakke som dekker behovene. Avklar tillegg og integrasjoner før tilbudet
            bekreftes.
          </p>
          <button
            type="button"
            className="text-link"
            onClick={() => {
              onChange({})
              setStep(0)
            }}
          >
            Nullstill behovsanalysen
          </button>
        </div>
      )}
    </details>
  )
}
