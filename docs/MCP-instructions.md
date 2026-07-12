# MCP Server — Setup & Usage (human guide)

This lets **Claude Desktop** read and edit your SBP JMS data by talking to a small
local program. Everything stays on your machine — no internet, no account, no URL.

> ⚠️ **It has full read/write access.** Claude can create, edit, **and delete** real
> records (jobs, budgets, POs, receipts, suppliers). Treat it like giving someone the
> keyboard. Back up `sbp-jms.db` before bulk changes (see "Where your data lives").

## One-time setup

### 1. Build the server
You need Rust installed (`rustup`). In a terminal:
```bash
cd "/Users/cameronoflaherty/Desktop/Claude Code/Projects/SBP-JMS/mcp"
cargo build --release
```
This produces the program at:
```
/Users/cameronoflaherty/Desktop/Claude Code/Projects/SBP-JMS/mcp/target/release/sbp-jms-mcp
```

### 2. Tell Claude Desktop about it
Open Claude Desktop → **Settings → Developer → Edit Config** (this opens
`claude_desktop_config.json`). Add the `sbp-jms` entry:
```json
{
  "mcpServers": {
    "sbp-jms": {
      "command": "/Users/cameronoflaherty/Desktop/Claude Code/Projects/SBP-JMS/mcp/target/release/sbp-jms-mcp"
    }
  }
}
```
If the file already has other servers, just add `"sbp-jms": { ... }` inside the
existing `"mcpServers"` block.

### 3. Restart Claude Desktop
Quit completely (Cmd+Q) and reopen. Click the tools/connector icon — you should see
**sbp-jms** with its tools listed. You're done.

## Using it

Just ask in plain English. Examples:
- "List all my active jobs."
- "Show the budget vs actual spend for job 1." *(uses the cost-code rollup)*
- "Add a supplier called Acme Concrete, trade Concreting."
- "On job 1, create a purchase order to Acme for $5,000 of formwork."
- "Which purchase orders are only partially received?"

Claude decides which tools to call. For anything destructive (delete/large edits),
ask it to show you the records first and confirm before it changes them.

## Good to know

- **The desktop app doesn't live-update.** If the app is open while Claude makes a
  change, you won't see it until you navigate/refresh that screen. They share the same
  database file safely — you don't have to close the app.
- **Where your data lives:** `~/Library/Application Support/com.sbp.jms/sbp-jms.db`.
  To back up, copy that file (with the app and Claude closed).
- **After updating the app/server code:** rebuild with `cargo build --release` (step 1)
  and restart Claude Desktop.

## Troubleshooting

- **Tools don't appear:** check the path in the config is exact and the file exists
  (`ls` the path from step 1); fully quit and reopen Claude Desktop.
- **See what's wrong without Claude:** run the inspector —
  ```bash
  cd "/Users/cameronoflaherty/Desktop/Claude Code/Projects/SBP-JMS"
  npx @modelcontextprotocol/inspector ./mcp/target/release/sbp-jms-mcp
  ```
  It opens a UI where you can list and call the tools directly.
- **Test safely against a scratch database:** set `SBP_JMS_DATA_DIR` to an empty
  folder before launching, e.g. `SBP_JMS_DATA_DIR=/tmp/sbp-test`.
