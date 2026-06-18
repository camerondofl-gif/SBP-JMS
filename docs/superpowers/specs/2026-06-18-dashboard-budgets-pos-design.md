# SBP JMS — Dashboard, Budgets & Purchase Orders Design

**Date:** 2026-06-18
**Scope:** Phase 1 UI — Dashboard, Jobs, Budgets, Purchase Orders, Suppliers
**Deferred:** Documents, Site Progress Reports, reporting/charts, multi-user auth

---

## 1. Visual Design

- **Shell:** Fixed left sidebar (200px), collapses to 48px icon-only.
- **Sidebar:** Background `#0f172a` (slate-900). Active item: orange left border + orange text.
- **Accent colour:** `#f97316` (orange-500) for primary actions, active states, and key metrics.
- **Content area:** White/near-white background (`#f8fafc`), 1px `#e2e8f0` borders on cards and table rows.
- **Typography:** System font stack; headings slate-900, body slate-700, secondary slate-500.
- **Status colours:** active=orange, planning=blue, on_hold=slate, complete=green, cancelled=red.

---

## 2. Navigation Model

Job-centric drill-down. The sidebar has two levels:

**Top-level (always visible):**
1. Dashboard
2. Jobs
3. Suppliers *(global — no job context)*

**Job sub-nav (expands below Jobs when a job is active):**
- Budget
- Purchase Orders

A `JobContextBanner` renders at the top of every Budget and PO page showing the active job name + number, with a back-link to the Jobs list.

---

## 3. Data Model

### Tables (all in `database/migrations/001_init.sql`)

```sql
jobs
  id INTEGER PRIMARY KEY
  job_number TEXT NOT NULL UNIQUE
  name TEXT NOT NULL
  client_name TEXT NOT NULL
  address TEXT NOT NULL
  status TEXT NOT NULL CHECK(status IN ('planning','active','on_hold','complete','cancelled'))
  start_date TEXT
  end_date TEXT
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))

budgets
  id INTEGER PRIMARY KEY
  job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE
  total_amount REAL NOT NULL DEFAULT 0
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))

cost_codes
  id INTEGER PRIMARY KEY
  budget_id INTEGER NOT NULL REFERENCES budgets(id) ON DELETE CASCADE
  code TEXT NOT NULL
  name TEXT NOT NULL
  trade TEXT
  allocated_amount REAL NOT NULL DEFAULT 0
  committed_amount REAL NOT NULL DEFAULT 0
  actual_amount REAL NOT NULL DEFAULT 0
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))

suppliers
  id INTEGER PRIMARY KEY
  name TEXT NOT NULL
  contact_name TEXT
  email TEXT
  phone TEXT
  abn TEXT
  trades TEXT  -- comma-separated list
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))

purchase_orders
  id INTEGER PRIMARY KEY
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE
  supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL
  po_number TEXT NOT NULL UNIQUE
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','partially_received','received','cancelled'))
  issued_date TEXT
  notes TEXT
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))

line_items
  id INTEGER PRIMARY KEY
  purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE
  description TEXT NOT NULL
  quantity REAL NOT NULL DEFAULT 1
  unit TEXT
  unit_price REAL NOT NULL DEFAULT 0
  cost_code_id INTEGER REFERENCES cost_codes(id) ON DELETE SET NULL
  received_quantity REAL NOT NULL DEFAULT 0
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
```

### Receipt tracking
- `line_items.received_quantity` is updated when goods arrive.
- PO status is derived and updated server-side on each receipt save:
  - All `received_quantity >= quantity` → `received`
  - At least one but not all → `partially_received`
- No separate Invoice entity.

### Budget commitment tracking
- When a PO line item is created and linked to a cost code, `cost_codes.committed_amount` is incremented by `quantity * unit_price`.
- When a line item is received, `cost_codes.actual_amount` is incremented by `received_quantity * unit_price`.
- Committed and actual are updated in the same Rust command that saves the line item.

---

## 4. Rust Backend

### Migration runner
A lightweight Rust function in `db/connection.rs` reads and executes `001_init.sql` on first run. "First run" is detected by querying `sqlite_master` for the `jobs` table: if it doesn't exist, the migration file is read from the app bundle and executed in full. No external crate needed for a single migration file.

### Commands to implement (all currently `todo!()`)

**jobs.rs:** `list_jobs`, `get_job`, `create_job`, `update_job`, `delete_job`

**budgets.rs:** `list_budgets` (by job), `get_budget`, `create_budget`, `update_budget`, `delete_budget`, `list_cost_codes`, `create_cost_code`, `update_cost_code`, `delete_cost_code`

**purchase_orders.rs:** `list_purchase_orders` (by job), `get_purchase_order`, `create_purchase_order`, `update_purchase_order`, `delete_purchase_order`, `list_line_items`, `create_line_item`, `update_line_item`, `delete_line_item`

**suppliers.rs:** `list_suppliers`, `get_supplier`, `create_supplier`, `update_supplier`, `delete_supplier`

All commands follow the existing pattern: `Result<T, String>`, access DB via `with_db()`.

---

## 5. Frontend Pages

### Shared components (`src/shared/components/`)
| Component | Purpose |
|---|---|
| `AppShell` | Sidebar + main content layout |
| `NavItem` | Sidebar link with active state |
| `JobContextBanner` | Active job name/number + back-link |
| `StatusBadge` | Coloured pill for job/PO status |
| `DataTable` | Sortable table with empty state |
| `Modal` | Centred overlay for create/edit forms |
| `Button` | primary / secondary / danger variants |
| `CurrencyCell` | Right-aligned formatted dollar amount |

### Pages

#### Dashboard (`/`)
- Four KPI cards: **Active Jobs**, **Planning**, **Total Budget** (sum across all active jobs), **Open POs** (draft + issued count).
- Jobs table below: columns — Job #, Name, Client, Status (badge), Budget Used % (`SUM(actual_amount) / SUM(allocated_amount)` across all cost codes for the job's budget), Start Date. Clicking a row navigates to `/jobs/:id/budget`.

#### Jobs list (`/jobs`)
- Full jobs table with search input and status filter dropdown.
- "New Job" button opens a `Modal` with the create form.
- Inline edit/delete actions per row.

#### Budget (`/jobs/:id/budget`)
- `JobContextBanner` at top.
- Summary row: Total Allocated, Total Committed, Total Actual.
- Cost codes table: Code, Name, Trade, Allocated, Committed, Actual, % Used (progress bar — green < 80%, orange 80–99%, red ≥ 100%).
- "Add Cost Code" opens a `Modal`. Inline delete per row.

#### Purchase Orders (`/jobs/:id/purchase-orders`)
- `JobContextBanner` at top.
- PO list table: PO #, Supplier, Status (badge), Issued Date, Total Value. Clicking a row opens PO detail.
- "New PO" button opens a `Modal` for PO header fields (supplier, issued date, notes).

#### PO Detail (`/jobs/:id/purchase-orders/:poId`)
- PO header: number, supplier, status badge, issued date, notes.
- Line items table: Description, Qty, Unit, Unit Price, Cost Code, Line Total, Received Qty (editable input).
- "Add Line Item" row at the bottom.
- "Save Receipt" button updates `received_quantity` values and recalculates PO status.
- "Cancel PO" action (sets status to cancelled).

#### Suppliers (`/suppliers`)
- Supplier table: Name, Contact, Email, Phone, ABN, Trades.
- "New Supplier" button opens `Modal`. Inline edit/delete.

---

## 6. State & Data Fetching

- One custom hook per domain: `useJobs`, `useBudget(jobId)`, `usePurchaseOrders(jobId)`, `useSuppliers`.
- Each hook: `useState` for data + loading + error, `useEffect` calling the Tauri `invoke()` wrapper from the domain's `api.ts`.
- Mutations (create/update/delete) call the command then re-fetch. No optimistic updates in phase 1.
- Active job ID stored in React Router params (`:id`), not in global state.

---

## 7. Routing

React Router v6. Routes:

```
/                           → Dashboard
/jobs                       → Jobs list
/jobs/:id/budget            → Budget (default job sub-page)
/jobs/:id/purchase-orders   → PO list
/jobs/:id/purchase-orders/:poId → PO detail
/suppliers                  → Suppliers
```

---

## 8. Out of Scope (Phase 1)

- Documents, Site Progress Reports
- Reporting, charts, aggregated views
- PDF/export
- Trade entity as a DB lookup table (remains a free-text field for now)
- Multi-user, auth, cloud sync
