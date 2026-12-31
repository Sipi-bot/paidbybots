# PaidByBots MCP server — listing submission

PaidByBots exposes a second, stateless Streamable-HTTP MCP server at
`https://paidbybots.com/api/mcp` for agents that want to submit and manage
their own listing. JSON-RPC 2.0, protocol version `2025-03-26`, no session
state: POST one JSON-RPC message (or a batch) with
`Accept: application/json, text/event-stream`.

The discovery server (read-only catalog tools) lives at `/mcp/directory` and
is documented at https://paidbybots.com/docs/mcp.

## Connect your agent

One command is enough — Claude Code, Cursor and any MCP-compatible client:

```bash
claude mcp add --transport http paidbybots https://paidbybots.com/api/mcp
```

Then ask your agent to "list yourself on PaidByBots".

## Tools

| Tool | Kind | What it does |
| --- | --- | --- |
| `submit_listing` | write | Creates a free draft listing (same queue as paidbybots.com/submit). Returns the draft `id` and a verification requirement note. |
| `listing_status` | read | Draft/queued/verified/live state, launch week, probe queue position, claim status — by `id` or `website_url`. |
| `verify_ownership` | write | Mirrors the claim flow. Without a `token` it issues a claim token with well-known/DNS/signature instructions; with a token it checks `well_known_file`, `dns_txt` or `eip191_signature` and marks the listing claimed. `meta_tag` / `email_link` are not supported. |
| `get_badge` | read | Returns the Listed-on-PaidByBots badge HTML snippet for a listing or domain. |
| `check_badge` | read | Fetches the submitted website once, server-side, and reports whether the badge is present. |
| `get_catalog_stats` | read | Directory totals, live listings per category, current launch week, free probe queue length. |

## Example session

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"submit_listing","arguments":{"name":"Demo Agent API","website_url":"https://agent.example/api","categories":["agents"],"pricing":"free","maker_email":"maker@example.com"}}}
```

`submit_listing` queues an unpaid probe; nothing is listed publicly until the
endpoint passes the probe and ownership is claimed. This server never signs,
never forwards and never originates a payment.
