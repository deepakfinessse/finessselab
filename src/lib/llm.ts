/**
 * Optional hosted-model layer.
 *
 * The Lab is fully functional without this — every AI surface falls back to the local
 * engine in `ai.ts`. Point this at your own server-side proxy and the same surfaces
 * start returning model-written prose instead of composed prose.
 *
 * Deliberately NOT a place to paste an API key: the endpoint is expected to be a proxy
 * you control that holds the key server-side. A key in the browser is a key in public.
 */

const ENDPOINT_KEY = 'thelab.llm.endpoint'

export function getEndpoint(): string {
  return localStorage.getItem(ENDPOINT_KEY) ?? ''
}

export function setEndpoint(url: string) {
  if (url) localStorage.setItem(ENDPOINT_KEY, url)
  else localStorage.removeItem(ENDPOINT_KEY)
}

export function isLive(): boolean {
  return Boolean(getEndpoint())
}

export interface LlmRequest {
  /** What the caller wants: 'standup' | 'client_update' | 'escalation' | 'rewrite' | 'freeform' */
  intent: string
  /** The locally-composed draft; the model refines rather than invents. */
  draft: string
  /** Structured state the model may reference. Never send more than the view needs. */
  context?: Record<string, unknown>
  instruction?: string
}

/**
 * Refine a locally-generated draft. Resolves to the original draft if no endpoint is
 * configured or the call fails, so callers never need a fallback branch.
 */
export async function refine(req: LlmRequest, signal?: AbortSignal): Promise<{ text: string; live: boolean }> {
  const endpoint = getEndpoint()
  if (!endpoint) return { text: req.draft, live: false }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-5',
        intent: req.intent,
        instruction:
          req.instruction ??
          'Tighten this draft for a senior marketing-agency audience. Keep every fact, date and number exactly as given — you may not invent, infer or soften them. Return prose only, no preamble.',
        draft: req.draft,
        context: req.context ?? {},
      }),
      signal,
    })
    if (!res.ok) throw new Error(`${res.status}`)
    const data = await res.json()
    const text = typeof data === 'string' ? data : (data.text ?? data.content ?? data.completion)
    return { text: typeof text === 'string' && text.trim() ? text.trim() : req.draft, live: true }
  } catch {
    return { text: req.draft, live: false }
  }
}
