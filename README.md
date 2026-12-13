# Breachless MCP server

[![Breachless MCP connector](https://glama.ai/mcp/connectors/dev.breachless/rules/badges/score.svg)](https://glama.ai/mcp/connectors/dev.breachless/rules)

Prop firm rules for 53 firms, for AI assistants. Each rule comes in the firm's own words, with a link to the firm's page and the date we checked it. A monitor reads the firms' rule pages every day.

The firm's dashboard is the final word.

- Server: `https://breachless.dev/mcp` (streamable HTTP)
- Read-only. No account, no sign-in, no key.
- Site: https://breachless.dev
- Setup guide: https://breachless.dev/ai
- MCP Registry name: `dev.breachless/rules`
- Glama: https://glama.ai/mcp/connectors/dev.breachless/rules (tool scores, health checks, try it in the MCP Inspector)

This repository holds only this README, the registry entry (`server.json`) and the licence. The server code and the rule data are not here.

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

## Questions to try

- What is the daily loss limit on the FTMO 2-Step, and when does the day start in UTC?
- Which crypto prop firms allow bots? Give the firm's own wording for each.
- Which firms changed a rule since 1 November 2026?

## Without connecting

Every firm has its rules in one Markdown file, for example https://breachless.dev/ftmo.md. Any AI that can read web pages can use it.

## Author

Eduard Meshchanin, https://breachless.dev

## Licence

MIT, for this README and the config examples (see LICENSE). The rule data served by https://breachless.dev is not covered by this licence.
