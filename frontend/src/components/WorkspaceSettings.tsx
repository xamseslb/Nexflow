// Brukerens arbeidsflateinnstillinger, inkludert mørkt/lyst tema.
// Lagring av tema håndteres av lib/useAppearance.ts.

import { Moon, Sun, BookOpen, PlugZap, Check } from 'lucide-react'
import type { Theme } from '@/lib/useAppearance'
import { Button } from './ui/button'

export function WorkspaceSettings({
  theme,
  choose,
  saving,
  error,
  onTour,
  onProjects,
  demo = false,
}: {
  theme: Theme
  choose: (theme: Theme) => void
  saving: boolean
  error: string
  onTour: () => void
  onProjects: () => void
  demo?: boolean
}) {
  return (
    <div className="settings-workspace">
      <section className="settings-section" data-tour="appearance">
        <header>
          <h2>Utseende</h2>
          <p>
            Velg arbeidsflaten du trives med.{' '}
            {demo ? 'Demovalget lagres i denne nettleseren.' : 'Valget lagres på kontoen din.'}
          </p>
        </header>
        <div className="theme-options">
          {(['dark', 'light'] as const).map((value) => (
            <button
              key={value}
              className={'theme-option theme-preview-' + value}
              disabled={saving}
              aria-pressed={theme === value}
              onClick={() => choose(value)}
            >
              <span className="theme-preview" aria-hidden="true">
                <i />
                <span>
                  <b />
                  <b />
                  <b />
                </span>
              </span>
              <span>
                {value === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
                {value === 'dark' ? 'Mørkt' : 'Lyst'}
                {theme === value && <Check size={16} />}
              </span>
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </section>
      <section className="settings-section">
        <header>
          <h2>
            <PlugZap size={18} /> Tilkoblinger
          </h2>
          <p>Arbeidsflytene kan brukes mens eksterne tjenester klargjøres.</p>
        </header>
        <dl className="connection-list">
          <div>
            <dt>Bedriftsoppslag og automatisk søk</dt>
            <dd>Styres under Finn bedrifter</dd>
          </div>
          <div>
            <dt>Telefoni og samtaleopptak</dt>
            <dd>
              <span className="status-neutral">Ikke tilkoblet</span>
            </dd>
          </div>
          <div>
            <dt>Utsending og mottak av SMS / e-post</dt>
            <dd>
              <span className="status-neutral">Ikke tilkoblet</span>
            </dd>
          </div>
          <div>
            <dt>Overføring av ordre til leverandør</dt>
            <dd>
              <span className="status-neutral">Ikke tilkoblet</span>
            </dd>
          </div>
        </dl>
        <p className="muted">
          Kundesvar og oppfølging kan registreres manuelt. Ingen meldinger eller ordre sendes
          automatisk til eksterne tjenester.
        </p>
      </section>
      <section className="settings-section settings-actions">
        <div>
          <h2>
            <BookOpen size={18} /> Hjelp og arbeidsområde
          </h2>
          <p>Se omvisningen på nytt eller administrer prosjektet.</p>
        </div>
        <div>
          <Button variant="outline" onClick={onTour}>
            Start hele omvisningen
          </Button>
          <Button variant="outline" onClick={onProjects}>
            Åpne prosjekter
          </Button>
        </div>
      </section>
    </div>
  )
}
