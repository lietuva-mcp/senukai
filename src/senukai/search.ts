import { UnreadableError } from '#errors/unreadable-error'
import { unescaped } from '#site/html'

/** Senukai's own site. */
export const SENUKAI = new URL('https://www.senukai.lt')

/** A price as the tile shows it, with the unit it is for when the tile names one, and the amount it is labelled. */
export type Price = { shown: string; amount: number; currency: string }

/** One of a tile's key specs, as the tile writes it: its value often leaves the unit out. */
export type Spec = { name: string; value: string }

/** One search tile, in the site's own words. */
export type Product = {
  /** The site's product id. */
  id: string
  /** The code ending the product page's address: its id in base 36. */
  code: string
  name: string
  /** "Įprasta kaina": what anyone pays. */
  regular_price: Price
  /** "Lojalumo kaina": the price with a Senukai loyalty account, not an anonymous visitor's; null where none is shown. */
  loyalty_price: Price | null
  specs: Spec[]
  /** The product's page, without the search's tracking. */
  url: string
}

/** The site's search page; the site redirects /paieska/ here. */
const SEARCH_PATH = '/paieska'

const TILE = /data-test="ksd-product-card" data-id="([1-9]\d{0,15})"/g
/** The tile's buttons, after everything read from it. */
const TILE_END = 'data-test="ksd-product-card-actions"'
const TITLE =
  /<p class="ksd-product-card-title"[^>]*\stitle="([^"]*)"[^>]*><a [^>]*\shref="([^"]*)"/
const PRICE_TAG = 'data-test="ksd-price-tag"'
/** A price's label, its tag holding the amount it is labelled with and the price shown, then the unit it is for. */
const PRICE =
  /<p [^>]*>([^<]*)<\/p><div [^>]*data-test="ksd-price-tag"[^>]*><div [^>]*aria-label="(\d+(?:\.\d+)?) ([A-Z]{3})"[^>]*>([^<]+)<\/div>(?:<p [^>]*>\s*\/\s*([^<]+)<\/p>)?/g
const REGULAR = 'Įprasta kaina'
const LOYALTY = 'Lojalumo kaina'
const DETAILS = 'data-test="ksd-details"'
const SPEC =
  /<li\b[^>]*><span\b[^>]*>([^<]+?)(?:<!-- -->)?:<\/span><span\b[^>]*>([^<]*)<\/span><\/li>/g
/** A product's page: a slug, then its code. */
const PRODUCT_PATH = /^\/p\/[^/]+\/([0-9a-z]+)$/

const SCRIPT = /<script\b[\s\S]*?<\/script>/gi
/**
 * The search's own "no results" heading, as the page renders it: every page's script data holds the same words, so
 * they prove nothing until they are the page's text.
 */
const NO_RESULTS = />\s*Nerasta rezultatų:/

/** The site's search page for query: its first page, in the site's own order. */
export function searchUrl(site: URL, query: string): URL {
  const url = new URL(SEARCH_PATH, site)
  url.searchParams.set('q', query)
  return url
}

/**
 * The first limit tiles of a search page, each once, in the page's order. A page with no tiles is an error unless
 * the site itself says nothing was found: an empty list would claim no product exists.
 */
export function readSearch(page: string, site: URL, limit: number): Product[] {
  if (NO_RESULTS.test(page.replace(SCRIPT, ''))) return []
  const products: Product[] = []
  const seen = new Set<string>()
  for (const tile of page.matchAll(TILE)) {
    const id = tile[1]
    if (id === undefined || seen.has(id)) continue
    seen.add(id)
    // A tile missing its end runs into the next one, whose regular price then makes it unreadable.
    const end = page.indexOf(TILE_END, tile.index)
    if (end < 0) throw new UnreadableError()
    products.push(readTile(page.slice(tile.index, end), id, site))
    if (products.length === limit) break
  }
  if (products.length === 0) throw new UnreadableError()
  return products
}

function readTile(tile: string, id: string, site: URL): Product {
  const title = TITLE.exec(tile)
  const name = text(title?.[1])
  const code = BigInt(id).toString(36)
  const url = productLink(unescaped(title?.[2] ?? ''), code, site)
  if (name === '' || url === null) throw new UnreadableError()
  const { regular, loyalty } = prices(tile)
  return { id, code, name, regular_price: regular, loyalty_price: loyalty, specs: specs(tile), url }
}

/**
 * The tile's regular price and its loyalty price, if it shows one. Every price tag must be one of the two: a price
 * under any other label is one these tools do not know the terms of.
 */
function prices(tile: string): { regular: Price; loyalty: Price | null } {
  const found = [...tile.matchAll(PRICE)]
  if (found.length !== tile.split(PRICE_TAG).length - 1) throw new UnreadableError()
  let regular: Price | null = null
  let loyalty: Price | null = null
  for (const [, label, amount, currency, shown, unit] of found) {
    const each = text(unit)
    const price = {
      shown: each === '' ? text(shown) : `${text(shown)} / ${each}`,
      amount: Number(amount),
      currency: currency ?? '',
    }
    const kind = text(label)
    if (kind === REGULAR && regular === null) regular = price
    else if (kind === LOYALTY && loyalty === null) loyalty = price
    else throw new UnreadableError()
  }
  if (regular === null) throw new UnreadableError()
  return { regular, loyalty }
}

/** The tile's key specs that read cleanly as a name and a value. */
function specs(tile: string): Spec[] {
  const at = tile.indexOf(DETAILS)
  if (at < 0) return []
  return [...tile.slice(at).matchAll(SPEC)]
    .map(([, name, value]) => ({ name: text(name), value: text(value) }))
    .filter((spec) => spec.name !== '' && spec.value !== '')
}

/** Text as the page holds it, its entities read and its spaces, the site's no-break ones among them, plain. */
function text(html: string | undefined): string {
  return unescaped(html ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The tile's product page on the site, without the search's tracking, or null for a link anywhere else or to another
 * product: a page linking off the site would otherwise have its link answered as Senukai's.
 */
function productLink(href: string, code: string, site: URL): string | null {
  let link: URL
  try {
    link = new URL(href, site)
  } catch {
    return null
  }
  if (link.origin !== site.origin || PRODUCT_PATH.exec(link.pathname)?.[1] !== code) return null
  return `${site.origin}${link.pathname}`
}
