// Kontobundet mørkt/lyst tema med lokal cache og Supabase-brukermetadata.
// Demoens temavalg lagres lokalt uten å oppdatere en ekte brukerkonto.

import { useEffect, useRef, useState } from 'react'
import { supabase } from './api'

export type Theme = 'dark' | 'light'

function cached(owner: string): Theme {
  try {
    return localStorage.getItem('nexflow:theme:' + owner) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/** Appearance is account data; a local cache also covers demo and offline visits. */
export function useAppearance(owner: string) {
  const [theme, setTheme] = useState<Theme>(() => cached(owner))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const choiceVersion = useRef(0)
  useEffect(() => {
    let cancelled = false
    const version = ++choiceVersion.current
    setTheme(cached(owner))
    setError('')
    if (owner && owner !== 'demo' && supabase) {
      supabase.auth
        .getUser()
        .then(({ data }) => {
          const saved = data.user?.user_metadata?.nexflow_theme
          if (
            !cancelled &&
            version === choiceVersion.current &&
            (saved === 'light' || saved === 'dark')
          ) {
            setTheme(saved)
            try {
              localStorage.setItem('nexflow:theme:' + owner, saved)
            } catch {
              /* Optional cache. */
            }
          }
        })
        .catch(() => {
          /* Keep the local choice when account lookup is unavailable. */
        })
    }
    return () => {
      cancelled = true
    }
  }, [owner])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#11151c' : '#f6f7f9')
  }, [theme])
  async function choose(next: Theme) {
    if (saving) return
    const version = ++choiceVersion.current
    setTheme(next)
    setError('')
    try {
      localStorage.setItem('nexflow:theme:' + owner, next)
    } catch {
      /* Optional cache. */
    }
    if (!owner || owner === 'demo' || !supabase) return
    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ data: { nexflow_theme: next } })
      if (error) throw error
    } catch {
      if (version === choiceVersion.current)
        setError(
          'Temaet er endret på denne enheten. Kunne ikke lagre det på kontoen. Prøv igjen når du er på nett.',
        )
    } finally {
      setSaving(false)
    }
  }
  return { theme, choose, saving, error }
}
