# Breachless MCP server

[![Breachless MCP connector](https://glama.ai/mcp/connectors/dev.breachless/rules/badges/score.svg)](https://glama.ai/mcp/connectors/dev.breachless/rules)

Prop firm rules for 57 firms, for AI assistants. Each rule comes in the firm's own words, with a link to the firm's page and the date we checked it. A monitor reads the firms' rule pages every day.

The firm's dashboard is the final word.

- Server: `https://breachless.dev/mcp` (streamable HTTP)
- Read-only. No account, no sign-in, no key.
- Site: https://breachless.dev
- Setup guide: https://breachless.dev/ai
- MCP Registry name: `dev.breachless/rules`
- Glama: https://glama.ai/mcp/connectors/dev.breachless/rules (tool scores, health checks, try it in the MCP Inspector)

This repository holds the server code (the same code that runs at `https://breachless.dev/mcp`) and a small wrapper to run it on your own computer. The rule data is not in the repository: the server downloads it from https://breachless.dev/mcp-data.json, which is rebuilt with every update of the site.

## Tools

| Tool | What it returns |
| --- | --- |
| `list_firms` | The firms, by market (crypto, CFD, futures) and by their rule on bots. |
| `get_rules` | One firm's rules, by plan and topic: daily loss, max loss, payouts, bots, hedging, news, consistency, day start. |
| `compare_firms` | Two or three firms on one topic. |
| `rule_changes` | What changed since a date: the old rule, the new rule, the date, the source. |
| `room_before_breach` | The calculator from the firm's page: daily floor, max-loss floor and the room left, futures included. |

## Connect

### Claude (claude.ai and desktop app)

Customize > Connectors > Add > Add custom connector. URL `https://breachless.dev/mcp`, name Breachless, no sign-in. Then turn it on under Connectors in a chat. Step by step: https://breachless.dev/ai

### Claude Code

```
claude mcp add --transport http breachless https://breachless.dev/mcp
```

### ChatGPT (web)

Plugins > + > Add custom MCP server. Name Breachless, URL `https://breachless.dev/mcp`, authentication: No authentication. Plans where this works: https://breachless.dev/ai

### Cursor

`~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "breachless": {
      "url": "https://breachless.dev/mcp"
    }
  }
}
```

### VS Code

`.vscode/mcp.json`:

```json
{
  "servers": {
    "breachless": {
      "type": "http",
      "url": "https://breachless.dev/mcp"
    }
  }
}
```

## Run it locally

Node.js 20 or newer.

```
git clone https://github.com/eduard627/breachless-mcp
cd breachless-mcp
npm install
npm start
```

The server is then at `http://127.0.0.1:3000/mcp` (streamable HTTP; `PORT=4000 npm start` for another port). Point your client there instead of `https://breachless.dev/mcp`.

- On start it downloads https://breachless.dev/mcp-data.json into `api/_data/mcp.json`, and again when that copy is more than a day old (`npm start -- --refresh` to download now). If the download fails, it keeps using the copy it has.
- It listens on 127.0.0.1 only and refuses requests from web pages of other sites.
- Read-only: it answers from that file and calls nothing else. It writes one log line per tool call (tool name and client type), nothing more.
- `npm test` checks the repository and starts the server once.

Files: `api/mcp.mjs` (the MCP endpoint), `api/_mcp_tools.js` (the five tools), `api/_mcp_calc.js` (the calculator of the firm pages), `local.mjs` (the local wrapper).

## Data

https://breachless.dev/mcp-data.json is the file the server reads, the same on breachless.dev and here. The field `built` gives the build date; `license` repeats the terms below.

## Questions to try

- What is the daily loss limit on the FTMO 2-Step, and when does the day start in UTC?
- Which crypto prop firms allow bots? Give the firm's own wording for each.
- Which firms changed a rule since 1 November 2026?

## Without connecting

Every firm has its rules in one Markdown file, for example https://breachless.dev/ftmo.md. Any AI that can read web pages can use it.

## Author

Eduard Meshchanin, https://breachless.dev

## Licence

Code: MIT (see LICENSE).

Data (https://breachless.dev/mcp-data.json and anything made from it): CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) for our part: the structure, the statuses, the dates and the rule texts we wrote. Attribution: "Source: breachless.dev" with a link to https://breachless.dev.

Quotes: the word-for-word quotes in the data (`firm_quote` and other quote fields) belong to the firms they are quoted from. They are given as quotes, each with its source, and the CC BY licence does not cover them.
