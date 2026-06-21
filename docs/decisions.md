# Open Decisions & Non-Goals

## Open Decisions

| Decision | Status | Notes |
|---|---|---|
| Migration runner | Deferred | Need a lightweight runner (e.g. custom Rust fn or `refinery` crate). Schema files go in `database/migrations/` now; runner wired in next phase. |
| Trade entity persistence | Deferred | `Trade` appears in glossary and type stubs but has no table/commands. Decide: lookup table or text tag? |
| Document file storage | Deferred | `file_path` is a string. Decide: copy files into app data dir, or reference original paths. Security implications differ. |
| Money precision | Deferred | Currently `REAL`. If rounding errors surface in budget reconciliation, switch to `INTEGER` cents. |
| Site Progress mutability | Deferred | Currently immutable. Confirm with stakeholders: allow edits, or prefer versioning? |
| Reporting format | Deferred | No decision on summaries/exports yet. |

## Non-Goals (current phase)

- No cloud sync — SQLite is local only
- No multi-user / auth — single user, no login
- No PDF generation or export
- No email / notification system
- No mobile / web target — Tauri desktop only
- No CI/CD pipeline
- No reporting dashboards — data entry and retrieval only
