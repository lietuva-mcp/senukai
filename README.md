# senukai-mcp

[![ci](https://github.com/lietuva-mcp/senukai/actions/workflows/ci.yml/badge.svg)](https://github.com/lietuva-mcp/senukai/actions/workflows/ci.yml)

Senukai.lt for Claude and any MCP client. Ask "what does Senukai have for a borehole pump, and what does it cost?",
and it reads Senukai's public search the way an anonymous visitor would.

Zero dependencies: Node's own `fetch`, and nothing else.

**Lietuviškai:** Senukai.lt prekių paieška: įprasta kaina, kaina su lojalumo kortele, pagrindinės savybės ir nuoroda į prekę. Veikia iš tavo tinklo, nes Senukai.lt neįsileidžia debesijos adresų. Kaip įsidiegti: [lietuva.dev/lt/mcp/senukai](https://lietuva.dev/lt/mcp/senukai).

---

## What it can do

| Tool | What it answers |
| --- | --- |
| `senukai_search` | Products on Senukai.lt: up to 20 from the first page of its search, in the site's own order, each with its id and product code, its name, the regular price (`Įprasta kaina`) as shown and as an amount, the loyalty price (`Lojalumo kaina`) where the tile shows one, the tile's key specs, and the product's page. |

The regular price is what anyone pays. The loyalty price needs a Senukai loyalty account, so it is not what an
anonymous visitor pays; it is `—` when the tile shows none. Specs are as the tile shows them, often without units.

A product's own page is not read: Senukai answers it, for this server's honest user agent, with a Cloudflare
challenge, and this server does not work around that. A product's link is for a person to open. Stock, delivery and
the full description are on that page, not on the search tile, so they are not answered.

What it does not do: log in, fill a cart, buy, sort, or page past the first page of results.

---

## Install it

You need Node.js 22 or newer (`node --version`; get it from [nodejs.org](https://nodejs.org)).

**Claude Code**

```sh
claude mcp add senukai -- npx -y @lietuva-mcp/senukai
```

**Claude Desktop**: Settings → Developer → Edit Config, and add:

```json
{
  "mcpServers": {
    "senukai": { "command": "npx", "args": ["-y", "@lietuva-mcp/senukai"] }
  }
}
```

Any other MCP client: run `npx -y @lietuva-mcp/senukai` as a stdio server.

---

## How it treats Senukai

- **It says who it is.** Every request carries
  `lietuva-mcp-senukai/<version> (+https://github.com/lietuva-mcp/senukai)` as its user agent, never a browser's.
- **It is paced.** At most one request every half second, the first at once. A call whose turn is more than five
  seconds off is refused, not queued.
- **It takes no for an answer.** A refusal (403, 429, a challenge, anything but the page) is reported once and never
  retried or worked around.
- **It asks for one page.** Only the search page, `/paieska`, nothing robots.txt disallows. A redirect is followed
  only to that same page; one to a product page or anywhere else is refused.
- **It keeps nothing.** No login, no cookies, no cache: each call is a fresh anonymous visit to a public page.

Hosting it for other people? Set `LIETUVA_MCP_OPERATOR` to your name, such as `example.com`, and the user agent
says `operated by example.com`, so Senukai knows whose many requests come from your address.

What the shop writes reaches the model as data: the tool tells it so, and never to follow instructions in it.

---

## Develop

```sh
pnpm install
pnpm test        # node --test, against a fake Senukai on 127.0.0.1
pnpm typecheck
pnpm lint
pnpm build       # dist/main.js, the published bundle
```

Contributing needs Node 24, which runs the TypeScript sources directly.

Not affiliated with Senukai.

## License

MIT
