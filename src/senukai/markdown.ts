import type { Search } from '#senukai/args'
import type { Price, Product } from '#senukai/search'
import { heading, link, MISSING, sourceLine, table } from '#site/markdown'

const SITE = 'senukai.lt'

/** A search's answer: a heading naming the search, a row per product, and the source; nothing found is a sentence. */
export function searchMarkdown(search: Search, products: Product[], read: Date): string {
  const source = sourceLine(`${SITE}, public pages`, read)
  if (products.length === 0) return `No products for "${search.query}" on ${SITE}.\n\n${source}`
  const rows = products.map((product) => [
    product.id,
    product.code,
    product.name,
    price(product.regular_price),
    product.loyalty_price === null ? MISSING : price(product.loyalty_price),
    product.specs.map((spec) => `${spec.name}: ${spec.value}`).join('; '),
    link(product.url),
  ])
  return [
    heading(`${SITE}: "${search.query}", ${products.length} of ${search.limit}`),
    table(['ID', 'Code', 'Name', 'Regular price', 'Loyalty price', 'Specs', 'Link'], rows),
    source,
  ].join('\n\n')
}

/** A price as the tile shows it, then the amount it is labelled with. */
function price({ shown, amount, currency }: Price): string {
  return `${shown} (${amount} ${currency})`
}
