# SBP Job Management System — Project Context

## Project Summary

SBP JMS is a local-first desktop application for managing construction jobs end-to-end. It is built for project managers and site supervisors at construction firms who need to plan jobs, control budgets against cost codes, raise and track purchase orders with suppliers, and manage site documents (RFIs, drawings, schedules) — all without requiring a network connection. The system mirrors the real administrative workflow of a construction project: from initial job setup and budget allocation, through procurement and daily site reporting, to document closure. It is not a generic project-management tool; terminology and data models are intentionally construction-native.

---

## Domain Glossary

| Entity | Definition |
|---|---|
| **Job** | The top-level record for a construction project. Has a unique job number, client, site address, and lifecycle status (planning → active → on_hold → complete → cancelled). All other entities belong to a Job. |
| **Budget** | A financial plan attached to a Job. A Job may have one active Budget. The Budget's total amount is divided into Cost Codes. |
| **Cost Code** | A line in the Budget representing a category of spend (e.g. "01-Earthworks", "04-Concrete"). Tracks three amounts: allocated (budgeted), committed (POs raised), actual (invoices received). |
| **Trade** | A classification of work type (e.g. Carpentry, Electrical, Plumbing). Used to tag Cost Codes and Suppliers. Not a scheduling entity. |
| **Supplier** | A company or individual providing goods or services. Has contact details, ABN, and an association to one or more Trades. |
| **Purchase Order (PO)** | A formal order raised against a Supplier for a Job. Has a unique PO number, status (draft → issued → partially_received → received → cancelled), and a total amount derived from its Line Items. |
| **Line Item** | A single row on a Purchase Order: description, quantity, unit, unit price. May be tagged to a Cost Code for budget tracking. |
| **Document** | A tracked file or record attached to a Job. Types include: RFI, drawing, specification, contract, variation, other. Has a status lifecycle (open → in_review → closed / void) and optional due date. |
| **Site Progress Report** | A daily or weekly log authored on-site: work completed, issues raised, weather, next steps. Immutable once created (no update command by design). |

---

## Tech Stack Decisions

### Desktop Framework: Tauri 2 (not Electron)
Tauri was chosen over Electron because it uses the OS native webview (WebKit on macOS/Linux, WebView2 on Windows) rather than bundling Chromium, yielding a ~3–10 MB installer vs ~150 MB for Electron. The Rust backend provides a strong security boundary via an explicit capability allowlist, memory safety without a GC, and direct SQLite access without the overhead of Node's IPC model. The main tradeoff is that Tauri requires Rust familiarity for backend work, and the WebView rendering engine varies by OS (test on all platforms). That tradeoff is acceptable for a desktop-only internal tool.

### Frontend: React 18 + TypeScript 5, bundled by Vite
React was chosen for its ecosystem maturity, component model, and the volume of form-heavy UI this app requires. Vite is Tauri's recommended bundler — fast HMR, minimal config, native ESM. TypeScript is strict throughout; `tsconfig.json` enforces `noUnusedLocals`, `noUnusedParameters`, and `strict`.

### SQLite Driver: rusqlite (bundled) on the Rust side
SQLite access lives entirely in the Rust backend via `rusqlite` with the `bundled` feature (ships its own SQLite binary — no system SQLite dependency). Queries are raw SQL with Rust structs mapped via `serde`. The `tauri-plugin-sql` plugin is also included for potential future use but the primary data path goes through custom Tauri commands in `src-tauri/src/commands/`. WAL mode and foreign key enforcement are enabled at connection open time.

### Package Manager: pnpm
Faster installs, disk-efficient symlink store. Node ≥ 20, pnpm ≥ 9 required.

### Linting / Formatting
- **Frontend:** ESLint (typescript-eslint + react-hooks + react-refresh), Prettier (100-char width, double quotes, trailing commas)
- **Rust:** `cargo clippy` + `rustfmt` (default config)

### Test Runners
- **Frontend:** Vitest + Testing Library (jsdom environment). Tests live in `tests/frontend/` mirroring `src/`.
- **Rust:** `cargo test`. Unit tests co-located in `src-tauri/src/` as `#[cfg(test)]` modules.

---

## Folder Structure

```
SBP-JMS/
├── CLAUDE.md                        # ← you are here
├── index.html                       # Vite entry point
├── package.json
├── vite.config.ts                   # Vite + Vitest config
├── tsconfig.json / tsconfig.node.json
├── .eslintrc.json
├── .prettierrc
├── .gitignore
│
├── src/                             # React/TypeScript frontend
│   ├── main.tsx                     # React root mount
│   ├── App.tsx                      # App shell / router root
│   ├── vite-env.d.ts
│   ├── types/                       # Shared TypeScript interfaces (mirrors Rust models)
│   │   ├── index.ts                 # Re-exports everything
│   │   ├── job.ts
│   │   ├── budget.ts
│   │   ├── purchase-order.ts
│   │   ├── supplier.ts
│   │   ├── document.ts
│   │   └── site-progress.ts
│   ├── jobs/                        # Job domain feature slice
│   │   ├── api.ts                   # Tauri invoke() wrappers
│   │   ├── components/              # React components (empty — not yet built)
│   │   └── hooks/                   # React hooks (empty — not yet built)
│   ├── budgets/                     # Budget + CostCode feature slice
│   ├── purchase-orders/             # PO + LineItem feature slice
│   ├── suppliers/                   # Supplier feature slice
│   ├── documents/                   # Document/RFI feature slice
│   ├── site-progress/               # Site Progress Report feature slice
│   ├── shared/
│   │   ├── components/              # Reusable UI primitives (buttons, tables, forms)
│   │   └── utils/                   # Pure utility functions (formatters, validators)
│   └── assets/                      # Static files (icons, fonts)
│
├── src-tauri/                       # Tauri / Rust backend
│   ├── Cargo.toml
│   ├── tauri.conf.json              # Window, bundle, plugin config
│   ├── build.rs
│   ├── icons/                       # App icons (all sizes)
│   └── src/
│       ├── main.rs                  # Binary entry point
│       ├── lib.rs                   # Tauri builder, command registration
│       ├── commands/                # One file per domain; #[tauri::command] fns
│       │   ├── mod.rs
│       │   ├── jobs.rs
│       │   ├── budgets.rs
│       │   ├── purchase_orders.rs
│       │   ├── suppliers.rs
│       │   ├── documents.rs
│       │   └── site_progress.rs
│       ├── db/
│       │   ├── mod.rs
│       │   └── connection.rs        # DB init, WAL/FK pragmas, with_db() helper
│       └── models/                  # Rust structs (Serialize/Deserialize) matching DB rows
│           ├── mod.rs
│           ├── job.rs
│           ├── budget.rs
│           ├── purchase_order.rs
│           ├── supplier.rs
│           ├── document.rs
│           └── site_progress.rs
│
├── database/
│   ├── migrations/                  # SQL migration files (001_init.sql, etc.)
│   ├── schema/                      # Reference schema snapshots (not applied at runtime)
│   └── seeds/                       # Optional dev seed SQL
│
└── tests/
    ├── setup.ts                     # Vitest global setup (Testing Library matchers)
    └── frontend/                    # Frontend tests mirroring src/ structure
        ├── jobs/
        ├── budgets/
        ├── purchase-orders/
        ├── suppliers/
        ├── documents/
        └── site-progress/
```

---

## Conventions

### File & Directory Naming
- **Frontend files:** `kebab-case` (e.g. `purchase-order.ts`, `job-list.tsx`)
- **Rust files:** `snake_case` (e.g. `purchase_orders.rs`, `site_progress.rs`)
- **React components:** `PascalCase` named exports (e.g. `export function JobList()`)
- **Hooks:** `use` prefix, camelCase (e.g. `useJobs`, `useBudget`)

### Database
- **Tables:** `snake_case`, plural (e.g. `jobs`, `purchase_orders`, `line_items`)
- **Columns:** `snake_case` (e.g. `job_id`, `issued_date`, `total_amount`)
- **All tables** must have: `id INTEGER PRIMARY KEY`, `created_at TEXT NOT NULL DEFAULT (datetime('now'))`. Mutable tables also have `updated_at`.
- **Money:** stored as `REAL` (float, representing dollars). No cent-integer encoding yet; revisit if precision becomes an issue.
- **Dates:** stored as ISO-8601 strings (`TEXT`) in UTC.
- **Status enums:** stored as `TEXT` with a `CHECK` constraint in the migration.

### TypeScript / Frontend
- `src/types/` contains pure interfaces — no logic. Anything that imports from `@tauri-apps/api` lives in `api.ts` files, never in type files.
- Path aliases: `@/` → `src/`, `@types/` → `src/types/`, `@shared/` → `src/shared/`
- No barrel `index.ts` re-exports inside feature slices (only at `src/types/index.ts`).

### Rust / Backend
- Each command module (`commands/*.rs`) imports only from `models/` and `db/`. No cross-command imports.
- `with_db()` in `db/connection.rs` is the only way to access the connection — no direct mutex locking elsewhere.
- Return type of all Tauri commands is `Result<T, String>` (the `String` becomes the JS rejection reason).

### Commit Messages
`<type>(<scope>): <short description>` — e.g. `feat(jobs): add list_jobs command`, `fix(db): enable WAL mode on init`, `chore(deps): update tauri to 2.1.0`. Types: `feat`, `fix`, `chore`, `refactor`, `test`, `docs`.

---

## Non-Goals (for now)

- **No cloud sync** — SQLite file is local only; no replication, no remote database.
- **No multi-user / auth** — single user, no login screen, no role-based access.
- **No PDF generation or export** — documents are tracked by reference/path, not rendered.
- **No email / notification system** — no outbound integrations.
- **No mobile / web target** — Tauri desktop only; no responsive web build.
- **No CI/CD pipeline** — local dev only in this phase.
- **No reporting dashboards** — data entry and retrieval only; no charts or aggregated views yet.

---

## Open Decisions

| Decision | Status | Notes |
|---|---|---|
| Migration runner | Deferred | Will need a lightweight runner (e.g. custom Rust fn or `refinery` crate). Schema files go in `database/migrations/` now; runner wired in next phase. |
| Trade entity persistence | Deferred | `Trade` appears in domain glossary and type stubs but has no table or commands yet. Decide if it's a lookup table or just a text tag. |
| Document file storage strategy | Deferred | `file_path` is a string; need to decide: copy files into app data dir, or store references to original paths. Security implications differ. |
| Money precision | Deferred | Currently `REAL` (float). If rounding errors surface in budget reconciliation, switch to storing cents as `INTEGER`. |
| Site Progress Report mutability | Deferred | Currently immutable (no update command). Confirm with stakeholders whether edits should be allowed or if versioning is preferred. |
| Reporting format | Deferred | No decision on how summaries/exports are produced. |

---

## Self-Maintenance Protocol

> This file (`CLAUDE.md`) and any per-module context files (e.g. `*.context.md` or feature `README.md` files) are living documents. At the end of any task that introduces a new convention, architecture decision, dependency, folder, or notable gotcha, update the relevant context file **in the same session** — do not defer it. If something here is found to be stale, incomplete, or wrong, correct it immediately rather than working around it silently. Prefer trimming outdated content over letting the file grow indefinitely; this file should stay skimmable, not become a changelog.
