import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { afterEach, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { configFrom } from '#config'
import { SENUKAI, searchUrl } from '#senukai/search'
import { serverFor } from '#serve'
import { PACE_MS } from '#site/pacer'
import { PAGE_LIMIT } from '#site/reader'
import { Client } from '#test/client'
import { FakeSite, html, redirect } from '#test/fake-site'
import { tableRows, withoutDate } from '#test/markdown'

/**
 * The first page of Senukai's search for "grezinys" as its server rendered it (2026-11-27), trimmed to three of its 48
 * tiles: one with a loyalty price, one whose name holds an entity and whose prices name no unit, one with the regular
 * price alone. Its script data keeps the site's own "Nerasta rezultatų" title, which every page carries.
 */
const RESULTS = readFileSync(new URL('../fixtures/search.html', import.meta.url), 'utf8')

const GRID = '<div class="MuiBox-root mui-1jm5gcn" data-page="1">'
const FIRST_TILE =
  /<div class="MuiPaper-root[^"]*" data-test="ksd-product-card" data-id="1723383">[\s\S]*?(?=<div class="MuiPaper-root)/.exec(
    RESULTS,
  )?.[0] ?? ''
const FIRST_LINK = 'href="/p/giluminio-grezinio-vandens-siurblys-wilo-initial-3-750-w/10xrr'

/**
 * The search's own "no results". No such page was read: this is the results page's heading holding the title the
 * site's own text gives it, beside the same script data.
 */
function noResults(products: string): string {
  return RESULTS.replace(
    /<main[\s\S]*<\/main>/,
    '<main id="content"><h1 class="MuiTypography-root MuiTypography-h2-bold mui-1o31qvt" ' +
      `data-test="ksd-typography">Nerasta rezultatų: &quot;nieko&quot;</h1>${products}</main>`,
  )
}

/**
 * A page with no tiles whose script data holds the no-results title twice: escaped, as every page has it, and as
 * markup inside a string, as a page's script may hold HTML it has yet to render.
 */
const SCRIPTED = RESULTS.replace(/<main[\s\S]*<\/main>/, '<main id="content"></main>').replace(
  '</body>',
  '<script>self.__next_f.push([1,"{\\"__html\\":\\"<h1>Nerasta rezultatų: x</h1>\\"}"])</script></body>',
)

const END = 'data-test="ksd-product-card-actions"'

/** The results page with one thing in its tiles changed, by the query that is answered with it. */
const EDITED: Record<string, string> = {
  offsite: RESULTS.replaceAll(
    FIRST_LINK,
    FIRST_LINK.replace('/p/', 'https://elsewhere.example/p/'),
  ),
  mismatch: RESULTS.replaceAll('/10xrr?', '/10xrs?'),
  category: RESULTS.replaceAll(FIRST_LINK, 'href="/c/siurbliai/10xrr'),
  untitled: RESULTS.replace(
    'title="Giluminio gręžinio vandens siurblys Wilo INITIAL 3, 750 W"',
    'title=""',
  ),
  unpriced: RESULTS.replace('aria-label="3.09 EUR"', 'aria-label=""'),
  halfpriced: RESULTS.replace('aria-label="205 EUR"', 'aria-label=""'),
  loyaltyonly: RESULTS.replace(
    'mui-jw9ih8" data-test="ksd-typography">Įprasta kaina',
    'mui-jw9ih8" data-test="ksd-typography">Lojalumo kaina',
  ),
  proficard: RESULTS.replace('>Lojalumo kaina<', '>Proficard kaina<'),
  tworegular: RESULTS.replace('>Lojalumo kaina<', '>Įprasta kaina<'),
  specless: RESULTS.replaceAll('data-test="ksd-details"', 'data-test="ksd-other"'),
  unended:
    RESULTS.slice(0, RESULTS.lastIndexOf(END)) +
    RESULTS.slice(RESULTS.lastIndexOf(END) + END.length),
}

type World = { client: Client; site: FakeSite; elsewhere: FakeSite }

const worlds: World[] = []
afterEach(async () => {
  for (const world of worlds.splice(0)) {
    await world.client.close()
    await world.site.close()
    await world.elsewhere.close()
  }
})

/** The server under test, over a fake Senukai answering each search by its query. */
async function world(env: Record<string, string> = {}): Promise<World> {
  const elsewhere = await FakeSite.start((_request, response) => html(response, RESULTS))
  const site = await FakeSite.start((_request, response: ServerResponse, url) => {
    switch (`${url.pathname}?${url.searchParams.get('q') ?? ''}`) {
      case '/paieska?grezinys':
        return html(response, RESULTS)
      case '/paieska?twice':
        return html(response, RESULTS.replace(GRID, `${GRID}${FIRST_TILE}`))
      case '/paieska?nieko':
        return html(response, noResults(''))
      case '/paieska?recommended':
        return html(response, noResults(FIRST_TILE))
      case '/paieska?scripted':
        return html(response, SCRIPTED)
      case '/paieska?huge':
        return html(response, RESULTS.replace('</body>', `${' '.repeat(PAGE_LIMIT)}</body>`))
      case '/paieska?changed':
        return html(response, '<html><head><title>Just a moment...</title></head></html>')
      case '/paieska?refused':
        return html(response, '', 403)
      case '/paieska?moved':
        return redirect(response, '/paieska?q=grezinys')
      case '/paieska?code':
        return redirect(
          response,
          '/p/giluminio-grezinio-vandens-siurblys-wilo-initial-3-750-w/10xrr',
        )
      case '/paieska?away':
        return redirect(response, `${elsewhere.origin}/paieska?q=grezinys`)
      case '/paieska?loop':
        return redirect(response, '/paieska?q=loop')
      default: {
        const edited = EDITED[url.searchParams.get('q') ?? '']
        return url.pathname === '/paieska' && edited !== undefined
          ? html(response, edited)
          : html(response, '', 404)
      }
    }
  })
  const client = new Client(serverFor({ ...configFrom(env), site: new URL(site.origin) }))
  await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {} })
  const made = { client, site, elsewhere }
  worlds.push(made)
  return made
}

/** The answer's table rows, each by its column's header. */
function products(answer: { text: string }): Record<string, string>[] {
  const header = ['ID', 'Code', 'Name', 'Regular price', 'Loyalty price', 'Specs', 'Link']
  return tableRows(answer.text).map((row) =>
    Object.fromEntries(header.map((name, at) => [name, row[at] ?? ''])),
  )
}

test('a search answers each product once, with its prices, specs and page on the site', async () => {
  const { client, site } = await world()
  const answer = await client.call('senukai_search', { query: 'twice' })
  assert.equal(answer.isError, false, answer.text)
  const page = `${site.origin}/p`
  assert.equal(
    withoutDate(answer.text),
    [
      '## senukai.lt: "twice", 3 of 10',
      '',
      '| ID | Code | Name | Regular price | Loyalty price | Specs | Link |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      '| 1723383 | 10xrr | Giluminio gręžinio vandens siurblys Wilo INITIAL 3, 750 W | ' +
        '231,00 € / vnt. (231 EUR) | 205,00 € / vnt. (205 EUR) | Galia: 750; Įtampa: 230; ' +
        'Didžiausias vandens pakėlimo aukštis: 79; Didžiausias našumas: 4200 | ' +
        `[open](${page}/giluminio-grezinio-vandens-siurblys-wilo-initial-3-750-w/10xrr) |`,
      '| 1723444 | 10xtg | Giluminio gręžinio vandens siurblys IBO 3" Ti 15, 370 W | ' +
        '217,90 € (217.9 EUR) | 176,62 € (176.62 EUR) | Galia: 370; Įtampa: 230; ' +
        'Didžiausias vandens pakėlimo aukštis: 60; Didžiausias siurbimo gylis: 25; ' +
        `Didžiausias našumas: 3000 | [open](${page}/giluminio-grezinio-vandens-siurblys-ibo-3-ti-15-370-w/10xtg) |`,
      '| 1096647 | ni6f | Rankenėlė Domoletti 211BL / 128, 14.5 cm, matinė chromo sp. | ' +
        '3,09 € / vnt. (3.09 EUR) | — | Medžiaga: Metalas; Vienetai pakuotėje: 1 | ' +
        `[open](${page}/rankenele-domoletti-211bl-128-14-5-cm-matine-chromo-sp/ni6f) |`,
      '',
      '_Source: senukai.lt, public pages, read DATE._',
    ].join('\n'),
  )
})

test("a search asks the site's own search page, for the query trimmed", async () => {
  const { client, site } = await world()
  const answer = await client.call('senukai_search', { query: '  grezinys \n' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(site.seen.length, 1)
  assert.equal(site.seen[0]?.pathname, '/paieska')
  assert.deepEqual([...(site.seen[0]?.searchParams ?? [])], [['q', 'grezinys']])
  assert.equal(
    searchUrl(SENUKAI, 'grąžtas Makita').href,
    'https://www.senukai.lt/paieska?q=gr%C4%85%C5%BEtas+Makita',
  )
})

test('limit cuts the list at its first products', async () => {
  const { client } = await world()
  for (const [limit, want] of [
    [1, ['1723383']],
    [2, ['1723383', '1723444']],
    [20, ['1723383', '1723444', '1096647']],
  ] as const) {
    const answer = await client.call('senukai_search', { query: 'grezinys', limit })
    assert.equal(answer.isError, false, answer.text)
    assert.deepEqual(
      products(answer).map((p) => p.ID),
      want,
    )
    assert.match(
      answer.text,
      new RegExp(`^## senukai\\.lt: "grezinys", ${want.length} of ${limit}$`, 'm'),
    )
  }
})

test("the site's own no-results heading is one sentence, even beside products it shows instead", async () => {
  const { client } = await world()
  for (const query of ['nieko', 'recommended']) {
    const answer = await client.call('senukai_search', { query })
    assert.equal(answer.isError, false, answer.text)
    assert.equal(
      withoutDate(answer.text),
      `No products for "${query}" on senukai.lt.\n\n_Source: senukai.lt, public pages, read DATE._`,
    )
  }
})

test('a tile without key specs reads as missing them, never as empty', async () => {
  const { client } = await world()
  const answer = await client.call('senukai_search', { query: 'specless' })
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(
    products(answer).map((p) => p.Specs),
    ['—', '—', '—'],
  )
})

test('no answer is JSON', async () => {
  const { client } = await world()
  for (const query of ['grezinys', 'nieko']) {
    const answer = await client.call('senukai_search', { query })
    assert.equal(answer.isError, false, answer.text)
    assert.throws(() => JSON.parse(answer.text), SyntaxError, `"${query}" answered JSON`)
  }
})

test("the no-results title in the page's script data is not the empty state", async () => {
  const { client } = await world()
  const answer = await client.call('senukai_search', { query: 'scripted' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /not one these tools can read/)
})

test('a page past the size limit is an error saying so, and the server keeps serving', async () => {
  const { client } = await world()
  const answer = await client.call('senukai_search', { query: 'huge' })
  assert.equal(answer.isError, true)
  assert.match(answer.text, /not one these tools can read/)
  const after = await client.call('senukai_search', { query: 'grezinys' })
  assert.equal(after.isError, false, after.text)
})

test('a page that is neither results nor the empty state is an error, not an empty list', async () => {
  const { client } = await world()
  const answer = await client.call('senukai_search', { query: 'changed' })
  assert.equal(answer.isError, true)
  assert.match(answer.text, /not one these tools can read/)
})

test('Senukai refusing is an error, sent once and never retried', async () => {
  const { client, site } = await world()
  const answer = await client.call('senukai_search', { query: 'refused' })
  assert.equal(answer.isError, true)
  assert.match(answer.text, /HTTP 403; the request was sent once and is not retried/)
  assert.equal(site.seen.length, 1)

  const gone = await client.call('senukai_search', { query: 'gone' })
  assert.equal(gone.isError, true)
  assert.match(gone.text, /HTTP 404/)
})

test('a tile linking off the site, to another product, or to no product page is refused', async () => {
  const { client } = await world()
  for (const query of ['offsite', 'mismatch', 'category']) {
    const answer = await client.call('senukai_search', { query })
    assert.equal(answer.isError, true, `${query} answered ${answer.text}`)
    assert.match(answer.text, /not one these tools can read/)
  }
})

test('a tile that does not read cleanly is an error, not a product with a gap in it', async () => {
  const { client } = await world()
  for (const query of [
    'untitled',
    'unpriced',
    'halfpriced',
    'loyaltyonly',
    'proficard',
    'tworegular',
    'unended',
  ]) {
    const answer = await client.call('senukai_search', { query })
    assert.equal(answer.isError, true, `${query} answered ${answer.text}`)
  }
})

test('bad arguments are refused before Senukai is asked', async () => {
  const { client, site } = await world()
  for (const args of [
    {},
    { query: '  ' },
    { query: 5 },
    { query: '🔩'.repeat(201) },
    { query: 'grezinys', limit: 0 },
    { query: 'grezinys', limit: 21 },
    { query: 'grezinys', limit: 2.5 },
    { query: 'grezinys', limit: '5' },
  ]) {
    const answer = await client.call('senukai_search', args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
  }
  assert.equal(site.seen.length, 0)
  await client.call('senukai_search', { query: '🔩'.repeat(200), limit: 20 })
  assert.equal(site.seen.length, 1, 'the longest query and the highest limit were refused')
})

test('a redirect to the same page is followed in its own turn', async () => {
  const { client, site } = await world()
  const started = performance.now()
  const answer = await client.call('senukai_search', { query: 'moved' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(products(answer).length, 3)
  assert.equal(site.seen.length, 2)
  assert.ok(performance.now() - started >= PACE_MS - 5, 'the redirect was not paced')
})

test('a redirect to a product page is refused, not followed', async () => {
  const { client, site } = await world()
  const answer = await client.call('senukai_search', { query: 'code' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /redirected the search away/)
  assert.equal(site.seen.length, 1)
})

test('a redirect off the site is refused, and the other site never asked', async () => {
  const { client, elsewhere } = await world()
  const answer = await client.call('senukai_search', { query: 'away' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /redirected the search away/)
  assert.equal(elsewhere.seen.length, 0)
})

// Its own timeout: a loop never given up would otherwise hold the run open, failing nothing.
test('a redirect loop is given up after three', { timeout: 5_000 }, async () => {
  const { client, site } = await world()
  const answer = await client.call('senukai_search', { query: 'loop' })
  assert.equal(answer.isError, true, answer.text)
  assert.equal(site.seen.length, 4)
})

test('Senukai is asked at most once per pace, the first call at once', async () => {
  const { client } = await world()
  const started = performance.now()
  await client.call('senukai_search', { query: 'nieko' })
  assert.ok(performance.now() - started < PACE_MS, 'the first call waited')
  await client.call('senukai_search', { query: 'nieko' })
  assert.ok(performance.now() - started >= PACE_MS - 5, 'two calls came faster than the pace')
})

test('Senukai is told who is asking, and who runs the server when someone hosts it', async () => {
  const own = await world()
  await own.client.call('senukai_search', { query: 'nieko' })
  assert.match(
    own.site.agents[0] ?? '',
    /^lietuva-mcp-senukai\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/lietuva-mcp\/senukai\)$/,
  )

  const hosted = await world({ LIETUVA_MCP_OPERATOR: 'selan.ai' })
  await hosted.client.call('senukai_search', { query: 'nieko' })
  assert.match(
    hosted.site.agents[0] ?? '',
    /^lietuva-mcp-senukai\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/lietuva-mcp\/senukai; operated by selan\.ai\)$/,
  )
})

test('an operator name that could forge the user agent stops the server at start', () => {
  for (const operator of ['', 'a b', 'x) Mozilla/5.0 (', 'x'.repeat(101)]) {
    assert.throws(() => configFrom({ LIETUVA_MCP_OPERATOR: operator }), /LIETUVA_MCP_OPERATOR/)
  }
  assert.equal(configFrom({}).site.origin, 'https://www.senukai.lt')
})

test('a call the client cancels stops waiting for its turn', async () => {
  const { client } = await world()
  await client.call('senukai_search', { query: 'nieko' })
  const pending = client.call('senukai_search', { query: 'nieko' })
  await sleep(20)
  client.notify('notifications/cancelled', { requestId: 3 })
  const started = performance.now()
  const answer = await pending
  assert.equal(answer.isError, true)
  assert.ok(performance.now() - started < PACE_MS / 2, 'the cancelled call still waited its turn')
})

test("the one tool is listed under the server's own name", async () => {
  const { client } = await world()
  const listed = await client.request('tools/list', {})
  const names = (listed.result as { tools: { name: string }[] }).tools.map((t) => t.name)
  assert.deepEqual(names, ['senukai_search'])
})

test('what is not JSON-RPC, or a method nobody serves, is an error and the server keeps serving', async () => {
  const { client } = await world()
  const unknown = await client.request('resources/list', {})
  assert.equal((unknown.error as { code: number }).code, -32601)
  client.send('{not json')
  const ping = await client.request('ping', {})
  assert.deepEqual(ping.result, {})
})

test('the version the server answers with is the one package.json publishes', async () => {
  const { readFile } = await import('node:fs/promises')
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const { VERSION } = await import('#version')
  assert.equal(VERSION, pkg.version)
})
