import { ToolError } from '#errors/tool-error'

/**
 * A redirect to another page or origin: following it would answer, as the search's results, a page nobody asked for,
 * such as a product page, which Senukai answers this server with a challenge.
 */
export class RedirectedError extends ToolError {
  override name = 'RedirectedError'
  constructor() {
    super('the site redirected the search away from its results page, so it was not read')
  }
}
