---
title: AI agents (MCP)
---

# AI agents (MCP)

An AI agent (Claude Code, Cursor, VS Code and others) can read and write the site the way an editor does in the designer: pages, collections and their records, flows. It talks to the site with MCP (the Model Context Protocol), which is part of the API of the app:

```
https://your-site.com/api/cms/mcp
```

No other server is started. Like debug, it is on when `NODE_ENV=development` and off otherwise. `new CmsApi({ mcp: true })` turns it on in production too, `mcp: false` off everywhere.

## The key

The agent sends a key in the header `Authorization: Bearer <key>`, the same key that releases use:

- a token of the admin's **Access › Tokens** page (better: it can expire, and it can be deleted without changing the password), or
- `<DEV_ADMIN_USER>:<password>` of `.env`.

Wrong keys count as failed sign-ins: after a few, that address is locked out for a while. A key in the address (`?key=`) is not accepted: addresses end up in logs. A token that is deleted stops working within a minute.

## Connect an agent

Claude Code:

```
claude mcp add --transport http cms https://your-site.com/api/cms/mcp --header "Authorization: Bearer <token>"
```

Cursor (`.cursor/mcp.json`) and other clients that take a JSON file:

```json
{
  "mcpServers": {
    "cms": {
      "url": "https://your-site.com/api/cms/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

VS Code (`.vscode/mcp.json`): `{ "servers": { "cms": { "type": "http", "url": "…", "headers": { … } } } }`.

While developing, the address is that of the dev server: `http://localhost:11080/api/cms/mcp` (or the app's host, `http://cms-starter.app.localhost:11080/api/cms/mcp`). Keep files with a key out of git.

## What it can do

| | Tools |
| --- | --- |
| Start | `guide` (the formats of pages, data sources, collections and flows: the agent reads it first), `site`, `blocks` (the blocks with their fields and slots, and the app's functions) |
| Pages | `list_pages`, `get_page` (draft, published or a revision), `check_page`, `save_page`, `publish_page`, `unpublish_page`, `delete_page`, `page_revisions`, `revert_page`, `preview` (what an address shows: the status, the params, the data of its sources) |
| Data | `list_collections`, `save_collection`, `delete_collection`, `list_records`, `get_record`, `create_record`, `update_record`, `delete_record` |
| Flows | `list_flows`, `get_flow`, `flow_actions` (the step types and their options), `save_flow`, `delete_flow`, `test_flow`, `flow_runs` |
| The site in one file | `export_bundle`, `import_bundle` (checked only, unless `write`) |

Ask in your own words, for example:

> Add a collection of team members (name, role, photo, a short text in both languages), a page /team that shows them as cards, and a page for each member. Publish them when they look right.

## Safe by default

- `save_page` saves the **draft**. Visitors see a page only after `publish_page`. Every save keeps revisions, so `revert_page` (or **Revisions** in the designer) brings an earlier one back.
- Each save names the revision it was read at. When an editor saved in between, the agent is told to read it again, so neither overwrites the other.
- Pages are checked as in the designer (blocks, slots, expressions, addresses), and flows as when they are saved (a condition that is a plain text is refused).
- `test_flow` runs only the checks unless `mode: "save"`, which really writes records and sends mail.
- The tools that delete are marked as such, so a client can ask before it runs them.
- What an agent changes is by **mcp** in the revisions, the versions of flows and the records.

## The blocks

The blocks are code of the app's web side, which the server doesn't load. The designer sends their list (with the app's own blocks and functions) to the server when it is opened. On a new site, open **Site › Pages › Design** once; until then `blocks` says so, and the agent can learn the blocks from the pages that are there.
