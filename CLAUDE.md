# SBP Job Management System

Local-first desktop app for construction job management — jobs, budgets, purchase orders, site documents, and progress reports. Built for project managers and site supervisors; no network connection required.

**Tech:** Tauri 2 (Rust backend) + React 18 + TypeScript 5 + Vite + SQLite (rusqlite bundled)

## Context Docs

| Topic | File |
|---|---|
| Domain glossary (entities, lifecycles) | [docs/domain.md](docs/domain.md) |
| Tech stack decisions & rationale | [docs/stack.md](docs/stack.md) |
| Naming, DB, TS, Rust conventions | [docs/conventions.md](docs/conventions.md) |
| Open decisions & non-goals | [docs/decisions.md](docs/decisions.md) |
| MCP server wiring (for agents) | [docs/MCP.md](docs/MCP.md) |
| MCP setup & usage (human guide) | [docs/MCP-instructions.md](docs/MCP-instructions.md) |

## Folder Structure

```
SBP-JMS/
├── src/                        # React/TypeScript frontend
│   ├── types/                  # Shared TS interfaces (mirrors Rust models)
│   ├── jobs/                   # Feature slices: api.ts + components/ + hooks/
│   ├── budgets/
│   ├── purchase-orders/
│   ├── suppliers/
│   ├── documents/
│   ├── site-progress/
│   └── shared/                 # Reusable UI primitives and utils
├── src-tauri/src/
│   ├── commands/               # #[tauri::command] fns, one file per domain
│   ├── db/                     # connection.rs — with_db() helper, WAL/FK init
│   └── models/                 # Rust structs (Serialize/Deserialize)
├── database/
│   ├── migrations/             # SQL migration files (001_init.sql, …)
│   └── seeds/                  # Optional dev seed SQL
├── mcp/                        # Standalone MCP server (stdio) for Claude Desktop;
│                               # reuses src-tauri commands via sbp_jms_lib (see docs/MCP.md)
├── docs/                       # Context files (see table above)
└── tests/frontend/             # Vitest tests mirroring src/
```

## Self-Maintenance Protocol

At the end of any task that introduces a new convention, architecture decision, dependency, folder, or notable gotcha — update the relevant doc in `docs/` in the same session. If something is stale, fix it immediately. Prefer trimming over growing; these files should stay skimmable.

**MCP upkeep is part of feature rollout.** When you add, rename, or change the signature of a `#[tauri::command]`, update the MCP server in `mcp/` to match — add/adjust the `#[tool]` in `mcp/src/server.rs` and its input struct in `mcp/src/params.rs` — and refresh [docs/MCP.md](docs/MCP.md). A new domain or command is not usable by Claude until it is exposed there.
