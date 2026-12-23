import { useState, useEffect, useRef } from 'react'
import { request } from '@/lib/api'
import { isAdvice, type Advice } from '@/lib/automationAdvice'
import type { Opportunity } from '@/lib/automationGuide'
import type { adviceInput } from '@/lib/automationAdvice'

export function useAutomationAdvice(
  enabled: boolean,
  projectId: string,
  leadId: string,
  input: ReturnType<typeof adviceInput>,
  available: Opportunity[],
) {
  const [state, setState] = useState<{
    key: string
    pending?: boolean
    failed?: boolean
    result?: Advice
  }>()
  const running = useRef<AbortController | null>(null)
  const body = JSON.stringify(input)
  const path = '/projects/' + projectId + '/leads/' + leadId + '/automation-advice'
  const key = enabled ? path + body : ''
  useEffect(() => {
    setState(undefined)
    return () => {
      running.current?.abort()
      running.current = null
    }
  }, [key])
  async function ask() {
    if (!enabled || running.current) return
    const controller = new AbortController()
    running.current = controller
    setState({ key, pending: true })
    const timer = setTimeout(() => {
      controller.abort()
      if (running.current === controller) {
        running.current = null
        setState({ key, failed: true })
      }
    }, 8500)
    try {
      const result = await request<unknown>(path, {
        method: 'POST',
        body,
        signal: controller.signal,
      })
      if (!isAdvice(result, available, input.answer ?? undefined)) throw Error()
      if (!controller.signal.aborted) setState({ key, result })
    } catch {
      if (!controller.signal.aborted) setState({ key, failed: true })
    } finally {
      clearTimeout(timer)
      if (running.current === controller) running.current = null
    }
  }
  return { ask, ...(state?.key === key ? state : undefined) }
}
