import { ConfigError } from '#errors/config-error'
import { SENUKAI } from '#senukai/search'
import { VERSION } from '#version'

export type Config = {
  /** Where Senukai's site answers: its own, or a test's. */
  site: URL
  /** Who is asking, sent with every request rather than passing for a browser. */
  userAgent: string
}

const HOME = 'https://github.com/lietuva-mcp/senukai'

/** A name such as example.com: nothing that could close the comment and forge the rest of the header. */
const OPERATOR = /^[A-Za-z0-9][A-Za-z0-9.-]{0,99}$/

/**
 * The config this process's environment describes. LIETUVA_MCP_OPERATOR is for whoever hosts the server for others:
 * their name goes into the user agent, so a site seeing many people's requests from one address knows whose they are.
 */
export function configFrom(env: Record<string, string | undefined>): Config {
  return { site: SENUKAI, userAgent: userAgent(env.LIETUVA_MCP_OPERATOR) }
}

function userAgent(operator: string | undefined): string {
  if (operator === undefined) return `lietuva-mcp-senukai/${VERSION} (+${HOME})`
  if (!OPERATOR.test(operator)) {
    throw new ConfigError(
      'LIETUVA_MCP_OPERATOR must be a name such as example.com: letters, digits, dots and hyphens, at most 100.',
    )
  }
  return `lietuva-mcp-senukai/${VERSION} (+${HOME}; operated by ${operator})`
}
