# Conventions

## Naming

| Context | Convention | Example |
|---|---|---|
| Frontend files | `kebab-case` | `purchase-order.ts`, `job-list.tsx` |
| Rust files | `snake_case` | `purchase_orders.rs`, `site_progress.rs` |
| React components | `PascalCase` named exports | `export function JobList()` |
| React hooks | `use` prefix, camelCase | `useJobs`, `useBudget` |
| DB tables | `snake_case`, plural | `jobs`, `purchase_orders`, `line_items` |
| DB columns | `snake_case` | `job_id`, `issued_date`, `total_amount` |

## Database Rules
- Every table: `id INTEGER PRIMARY KEY`, `created_at TEXT NOT NULL DEFAULT (datetime('now'))`. Mutable tables also add `updated_at`.
- Money: `REAL` (dollars). Revisit if precision issues arise — switch to cents as `INTEGER`.
- Dates: ISO-8601 strings (`TEXT`) in UTC.
- Status enums: `TEXT` with a `CHECK` constraint in the migration.

## TypeScript / Frontend
- `src/types/` — pure interfaces, no logic. Tauri imports belong in `api.ts` files only.
- Path aliases: `@/` → `src/`, `@types/` → `src/types/`, `@shared/` → `src/shared/`
- No barrel `index.ts` re-exports inside feature slices (only at `src/types/index.ts`).

## Rust / Backend
- Each `commands/*.rs` imports only from `models/` and `db/`. No cross-command imports.
- `with_db()` in `db/connection.rs` is the only DB access point — no direct mutex locking elsewhere.
- All Tauri command return types: `Result<T, String>`.

## Commit Messages
`<type>(<scope>): <short description>`
Types: `feat`, `fix`, `chore`, `refactor`, `test`, `docs`
Example: `feat(jobs): add list_jobs command`
