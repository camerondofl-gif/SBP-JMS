# MCP Server (wiring for agents)

A standalone Rust binary (`mcp/`) that exposes the app's data to **Claude Desktop**
over **stdio**. Local-only: no network, no URL, no auth. Human setup lives in
[MCP-instructions.md](MCP-instructions.md).

## Architecture

- The `mcp` crate (`sbp-jms-mcp`) **path-depends on the app crate** and imports it as
  `sbp_jms_lib`. There is **no duplicated SQL** — each tool calls the existing
  `#[tauri::command]` function (e.g. `sbp_jms_lib::commands::jobs::list_jobs()`).
- It is a **separate process** from the app. On startup `main.rs` calls
  `sbp_jms_lib::db::init(dir)`, which opens the **same SQLite file** the app uses and
  populates the process-global `static DB` connection the commands read via `with_db()`.
- Concurrency is safe under SQLite WAL (many readers + one writer). `connection.rs`
  sets `PRAGMA busy_timeout=5000` so app and server wait for each other's writes
  instead of failing with `SQLITE_BUSY`.

## Files

| File | Role |
|---|---|
| `mcp/src/main.rs` | tokio entrypoint; resolves the DB dir; `db::init`; `serve(stdio())` |
| `mcp/src/server.rs` | `SbpServer` + one `#[tool]` per command; `ServerHandler` via `#[tool_handler]` |
| `mcp/src/params.rs` | tool input structs mirroring the `New*` models, deriving `JsonSchema` |

## DB path

Defaults to Tauri's app-data dir: `dirs::data_dir()/com.sbp.jms` (macOS:
`~/Library/Application Support/com.sbp.jms/sbp-jms.db`). Override the **directory**
with the `SBP_JMS_DATA_DIR` env var (used for tests against a throwaway DB).

## Conventions / gotchas

- **Tools map 1:1 to commands.** Reads return the model as pretty JSON; deletes return
  `{"success":true}`. Command `Err(String)` becomes a tool result with `isError: true`
  (so Claude can see and recover), not a JSON-RPC protocol error.
- **Inputs:** rmcp needs `Deserialize + schemars::JsonSchema`. The app's `New*` models
  derive only `Deserialize`, so `params.rs` defines mirror structs (using the
  `rmcp::schemars` re-export — do **not** add a separate `schemars` dep) and converts
  them via `From`. Update structs use `#[serde(flatten)]` over the matching `*Arg`.
- **Excluded domains:** `documents` and `site_progress` commands are `todo!()` stubs in
  the app and would panic — no tools exist for them yet. **This is the worked example
  of the maintenance rule:** when those commands are implemented, add their tools here.
- **No live refresh:** a write from the MCP server does not update an already-open app
  window; the app re-queries on navigation. Note this when reasoning about staleness.
- `rmcp` is pinned to the `transport-io` feature (stdio); `server` + `macros` are
  default. `ServerInfo`/`Implementation` are `#[non_exhaustive]` — build via `default()`
  then assign fields.

## Commands exposed

Jobs, budgets/cost codes, purchase orders/line items, receipts, suppliers,
programme (Gantt) versions/tasks/dependencies, SWMS (documents, task library,
subcontractor tracking, review checklist), and app settings all have 1:1 tools.
Notable ones:

| Tool | Input | Notes |
|---|---|---|
| `get_dashboard_kpis` | (none) | Returns `{ activeJobsCount, openPosCount, posValueThisMonth }` — used by dashboard. |
| `list_recent_purchase_orders` | `{ limit }` | Global list of POs across all jobs, ordered by creation date (newest first). Used by dashboard. |
| `list_tasks_for_date` | `{ date }` | Returns active job tasks scheduled for a given date (YYYY-MM-DD format). Used by dashboard. |
| `export_budget_to_excel` | `{ job_id }` | Exports budget + POs to `~/Desktop/{job_number}_Budget_Export.xlsx`. Returns the file path. Reuses `JobIdArg`. |
| `list_programme_versions` | `{ job_id }` | A job's Gantt versions, ordered by `display_order`. Reuses `JobIdArg`. |
| `duplicate_programme_version` | `{ id, new_name }` | Deep-copies a version's tasks + dependencies, remapping ids. |
| `list_programme_tasks` | `{ version_id }` | Tasks with their `dependencies` attached. Reuses `VersionIdArg`. |
| `bulk_update_programme_tasks` | `{ updates: [{ id, task }] }` | Batch reorder/edit; returns `{"success":true}`. |
| `add_task_dependency` | `{ task_id, depends_on_id, lag_days, dependency_type }` | `dependency_type` is one of `FS \| SS \| FF \| SF`. |
| `export_programme_to_excel` | `{ version_id }` | Exports a version as a Gantt-style Excel grid (coloured bar cells over a date axis) to `~/Desktop/{job_number}_{version_name}_Programme.xlsx`. Returns the file path. Reuses `VersionIdArg`. |
| `set_swms_tasks` | `{ swms_id, task_ids }` | Replaces the full set of library tasks selected on a SWMS. |
| `export_swms` | `{ id }` | Fills the SWMS Word template and saves the PDF into the job's Dropbox `SWMS/` folder (Desktop fallback). Requires LibreOffice + one app launch (template install). |
| `save_swms_review` | `{ subcontractor_swms_id, outcome, reviewed_by, items }` | Snapshots checklist results; `outcome` is `approved \| rejected`; each item is `{ item_text, result: pass\|fail\|na, notes }`. |
| `resolve_job_folder` | `{ job_id }` | Returns the job's Dropbox project folder, matched by job number under the configured roots. |
| `update_job_emergency_info` | `{ id, muster_point, fire_extinguishers, spill_kit, first_aid_kit, radio_channel, emergency_phone }` | Sets a job's Emergency Response Preparedness — job-specific, applied to every SWMS exported for that job from then on (not a per-SWMS field). |
| `get_setting` / `set_setting` / `list_settings` | `{ key }` / `{ key, value }` | App-wide key/value settings (e.g. `dropbox_current_root`, `dropbox_completed_root`). |

**SWMS exclusions:** `pick_and_store_subcontractor_swms` (interactive file picker),
`open_path`, `open_swms_request_email`, and `open_swms_bulk_request_email` (all open
desktop apps) need the user's desktop session and are app-only — no tools for them.

**PO exclusions:** `send_po_email` opens Outlook via AppleScript and needs the user's
desktop session — app-only, no tool for it.

## Maintaining it

When you add, rename, or change the signature of a `#[tauri::command]`:
1. Add/adjust the `#[tool]` in `server.rs` (call the command, wrap with `run`/`run_unit`).
2. Add/adjust the input struct + `From` impl in `params.rs` (or reuse an existing arg struct if the signature matches).
3. `cd mcp && cargo build`, then smoke-test with the MCP Inspector (see MCP-instructions.md).

A new domain is **not usable by Claude until exposed here.**
