import { RedirectedError } from '#errors/redirected-error'
import { RefusedError } from '#errors/refused-error'
import { UnreachableError } from '#errors/unreachable-error'
import { UnreadableError } from '#errors/unreadable-error'
import { messageOf } from '#mcp/server'
import { PACE_MS, Pacer } from '#site/pacer'

/** Past a search page's size (about 1.5 MB), so a page cannot fill this process's memory. */
export const PAGE_LIMIT = 12 * 1024 * 1024
const MAX_REDIRECTS = 3
const TIMEOUT_MS = 20_000

export type Page = { at: URL; text: string }

/**
 * Reads the site's pages as an anonymous visitor, paced: no cookie is kept, so no call carries another's, and a
 * redirect is followed only to the same page of the origin asked, its query aside, in its own turn. Anywhere else,
 * such as a product page, which Senukai answers this server with a challenge, is not asked at all.
 */
export class Reader {
  private readonly pacer = new Pacer(PACE_MS)
  private readonly userAgent: string

  constructor(userAgent: string) {
    this.userAgent = userAgent
  }

  /** The page at target and the address it was finally read from. */
  async get(target: URL, signal: AbortSignal): Promise<Page> {
    let at = target
    for (let redirects = 0; ; redirects++) {
      await this.pacer.wait(signal)
      const response = await this.fetch(at, signal)
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel()
        const next = redirected(response.headers.get('location'), at)
        if (
          next === null ||
          next.origin !== target.origin ||
          next.pathname !== target.pathname ||
          redirects === MAX_REDIRECTS
        ) {
          throw new RedirectedError()
        }
        at = next
        continue
      }
      if (response.status !== 200) {
        await response.body?.cancel()
        throw new RefusedError(response.status)
      }
      return { at, text: await limited(response) }
    }
  }

  private async fetch(at: URL, signal: AbortSignal): Promise<Response> {
    try {
      return await fetch(at, {
        headers: { 'user-agent': this.userAgent, accept: 'text/html' },
        redirect: 'manual',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
    } catch (error) {
      if (signal.aborted) throw error
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
      throw new UnreachableError(messageOf(cause))
    }
  }
}

function redirected(location: string | null, from: URL): URL | null {
  if (location === null) return null
  try {
    return new URL(location, from)
  } catch {
    return null
  }
}

async function limited(response: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  if (response.body === null) return ''
  for await (const chunk of response.body) {
    size += chunk.byteLength
    // Leaving the loop cancels the stream; cancelling it here would throw, the loop holding its lock.
    if (size > PAGE_LIMIT) throw new UnreadableError()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
