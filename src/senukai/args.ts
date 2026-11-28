import { ArgumentError } from '#errors/argument-error'

export const DEFAULT_PRODUCTS = 10
export const MAX_PRODUCTS = 20
export const MAX_QUERY = 200

/** A senukai_search call, its arguments believed. */
export type Search = { query: string; limit: number }

/**
 * A senukai_search call's arguments, checked against what the tool lists: a client does not hold a call to the
 * schema, and a query nobody can see the end of would otherwise be sent as it came.
 */
export function searchFrom(args: Record<string, unknown>): Search {
  const query = typeof args.query === 'string' ? args.query.trim() : ''
  if (query === '' || [...query].length > MAX_QUERY) {
    throw new ArgumentError(`query must be 1 to ${MAX_QUERY} characters`)
  }
  const limit = args.limit ?? DEFAULT_PRODUCTS
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > MAX_PRODUCTS) {
    throw new ArgumentError(`limit must be a whole number from 1 to ${MAX_PRODUCTS}`)
  }
  return { query, limit }
}
