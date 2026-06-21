# Tech Stack

## Desktop Framework: Tauri 2
Chosen over Electron for its native OS webview (WebKit/WebView2) — ~3–10 MB installer vs ~150 MB. Rust backend gives memory safety, a capability allowlist security boundary, and direct SQLite access without Node IPC overhead. Tradeoff: Rust required for backend work; WebView rendering varies by OS (test all platforms).

## Frontend: React 18 + TypeScript 5 + Vite
React for its ecosystem and component model (this app is form-heavy). Vite is Tauri's recommended bundler — fast HMR, native ESM. TypeScript is strict: `noUnusedLocals`, `noUnusedParameters`, `strict` all enabled.

## Database: rusqlite (bundled)
All SQLite access is in Rust via `rusqlite` with the `bundled` feature (no system SQLite dependency). Raw SQL queries, Rust structs mapped via `serde`. `tauri-plugin-sql` is present but the primary data path goes through custom Tauri commands in `src-tauri/src/commands/`. WAL mode and foreign key enforcement enabled at connection open.

## Package Manager: pnpm
Node ≥ 20, pnpm ≥ 9.

## Linting / Formatting
- **Frontend:** ESLint (typescript-eslint + react-hooks + react-refresh), Prettier (100-char width, double quotes, trailing commas)
- **Rust:** `cargo clippy` + `rustfmt`

## Test Runners
- **Frontend:** Vitest + Testing Library (jsdom). Tests in `tests/frontend/` mirroring `src/`.
- **Rust:** `cargo test`. Unit tests co-located as `#[cfg(test)]` modules.
