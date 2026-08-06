# PO List Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Filter button next to "New PO" on the purchase order list page that toggles a filter row for status, supplier, issued-date range, and keyword (including line item descriptions).

**Architecture:** A new Rust command batch-loads line items for a job (only fetched client-side when a keyword filter is first used). A pure TS function filters the already-loaded PO list client-side. A new `POFilterBar` component renders the toggle button + filter row; `POListPage` owns filter state and passes the filtered list to the table.

**Tech Stack:** Tauri 2 (Rust/rusqlite) command + MCP tool mirror, React 18 + TypeScript, Vitest.

Spec: `docs/superpowers/specs/2026-08-06-po-list-filters-design.md`

---

### Task 1: Backend command `list_line_items_by_job`

**Files:**
- Modify: `src-tauri/src/commands/purchase_orders.rs`

- [ ] **Step 1: Add the command**

Add this after `list_line_items` (after line 226, before `create_line_item`) in `src-tauri/src/commands/purchase_orders.rs`:

```rust
#[tauri::command]
pub fn list_line_items_by_job(job_id: i64) -> Result<Vec<LineItem>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT li.id, li.purchase_order_id, li.description, li.quantity, li.unit_price,
                    li.unit, li.cost_code_id, li.received_quantity
             FROM line_items li
             JOIN purchase_orders po ON po.id = li.purchase_order_id
             WHERE po.job_id = ?1",
        )?;
        let items = stmt
            .query_map(params![job_id], row_to_line_item)?
            .collect::<rusqlite::Result<Vec<LineItem>>>()?;
        Ok(items)
    })
}
```

- [ ] **Step 2: Build to verify it compiles**

Run: `cd src-tauri && cargo build`
Expected: builds with no errors (a dead-code warning is fine — it isn't registered yet).

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/commands/purchase_orders.rs
git commit -m "feat: add list_line_items_by_job command"
```

---

### Task 2: Register the command with Tauri

**Files:**
- Modify: `src-tauri/src/lib.rs:72`

- [ ] **Step 1: Add the command to the invoke handler**

In `src-tauri/src/lib.rs`, change:

```rust
            commands::purchase_orders::list_line_items,
```

to:

```rust
            commands::purchase_orders::list_line_items,
            commands::purchase_orders::list_line_items_by_job,
```

- [ ] **Step 2: Build to verify it compiles**

Run: `cd src-tauri && cargo build`
Expected: builds with no errors and no dead-code warning for `list_line_items_by_job` (it's now referenced by the handler macro).

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: register list_line_items_by_job with Tauri"
```

---

### Task 3: Expose the command via MCP

**Files:**
- Modify: `mcp/src/server.rs`

**Note:** `JobIdArg { job_id: i64 }` already exists in `mcp/src/params.rs` (used by `list_purchase_orders` and others) — reuse it, no new param struct needed.

- [ ] **Step 1: Add the tool**

In `mcp/src/server.rs`, add this after the `list_line_items` tool (after line 285, before `create_line_item`):

```rust
    #[tool(description = "List all line items across every purchase order on a job.")]
    async fn list_line_items_by_job(
        &self,
        Parameters(a): Parameters<JobIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::list_line_items_by_job(a.job_id))
    }
```

- [ ] **Step 2: Confirm `JobIdArg` is imported**

Run: `grep -n "JobIdArg" mcp/src/server.rs | head -3`
Expected: it's already imported/used elsewhere in the file (via the shared `params::*` glob import) — no import line to add.

- [ ] **Step 3: Build to verify it compiles**

Run: `cd mcp && cargo build`
Expected: builds with no errors.

- [ ] **Step 4: Commit**

```bash
git add mcp/src/server.rs
git commit -m "feat: expose list_line_items_by_job via MCP"
```

---

### Task 4: Frontend API call

**Files:**
- Modify: `src/purchase-orders/api.ts`

- [ ] **Step 1: Add `listByJob` to `lineItemsApi`**

In `src/purchase-orders/api.ts`, change:

```ts
export const lineItemsApi = {
  listByPO: (purchaseOrderId: number): Promise<LineItem[]> =>
    invoke("list_line_items", { purchaseOrderId }),
```

to:

```ts
export const lineItemsApi = {
  listByPO: (purchaseOrderId: number): Promise<LineItem[]> =>
    invoke("list_line_items", { purchaseOrderId }),
  listByJob: (jobId: number): Promise<LineItem[]> =>
    invoke("list_line_items_by_job", { jobId }),
```

- [ ] **Step 2: Commit**

```bash
git add src/purchase-orders/api.ts
git commit -m "feat: add lineItemsApi.listByJob"
```

---

### Task 5: `filterPurchaseOrders` pure function (TDD)

**Files:**
- Create: `src/purchase-orders/filterPos.ts`
- Test: `tests/frontend/purchase-orders/filterPos.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/frontend/purchase-orders/filterPos.test.ts`:

```ts
import { filterPurchaseOrders, type POFilters } from '@/purchase-orders/filterPos';
import type { PurchaseOrder, LineItem } from '@/types';

function po(overrides: Partial<PurchaseOrder> = {}): PurchaseOrder {
  return {
    id: 1,
    jobId: 1,
    poNumber: 'PO100-001',
    supplierId: 1,
    status: 'draft',
    issuedDate: null,
    totalAmount: 0,
    notes: null,
    supplierInvoiceRef: null,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

function lineItem(overrides: Partial<LineItem> = {}): LineItem {
  return {
    id: 1,
    purchaseOrderId: 1,
    description: '',
    quantity: 1,
    unitPrice: 1,
    unit: null,
    costCodeId: null,
    receivedQuantity: 0,
    ...overrides,
  };
}

const emptyFilters: POFilters = {
  search: '',
  statuses: [],
  supplierIds: [],
  dateFrom: null,
  dateTo: null,
};

describe('filterPurchaseOrders', () => {
  it('returns all POs when no filters are active', () => {
    const pos = [po({ id: 1 }), po({ id: 2 })];
    expect(filterPurchaseOrders(pos, emptyFilters, {})).toEqual(pos);
  });

  it('filters by status', () => {
    const pos = [po({ id: 1, status: 'draft' }), po({ id: 2, status: 'issued' })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, statuses: ['issued'] }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('filters by supplier', () => {
    const pos = [po({ id: 1, supplierId: 1 }), po({ id: 2, supplierId: 2 })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, supplierIds: [2] }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('excludes POs with no supplier when a supplier filter is active', () => {
    const pos = [po({ id: 1, supplierId: null }), po({ id: 2, supplierId: 2 })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, supplierIds: [2] }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('filters by issued date range inclusively', () => {
    const pos = [
      po({ id: 1, issuedDate: '2026-01-01' }),
      po({ id: 2, issuedDate: '2026-02-15' }),
      po({ id: 3, issuedDate: '2026-03-01' }),
    ];
    const result = filterPurchaseOrders(
      pos,
      { ...emptyFilters, dateFrom: '2026-02-01', dateTo: '2026-02-28' },
      {},
    );
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('excludes POs with no issued date once a date filter is active', () => {
    const pos = [po({ id: 1, issuedDate: null }), po({ id: 2, issuedDate: '2026-02-15' })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, dateFrom: '2026-01-01' }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('filters by keyword against PO number, notes, and invoice ref', () => {
    const pos = [
      po({ id: 1, poNumber: 'PO100-001', notes: null, supplierInvoiceRef: null }),
      po({ id: 2, poNumber: 'PO100-002', notes: 'urgent reorder', supplierInvoiceRef: null }),
      po({ id: 3, poNumber: 'PO100-003', notes: null, supplierInvoiceRef: 'INV-URGENT-9' }),
    ];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, search: 'urgent' }, {});
    expect(result.map((p) => p.id).sort()).toEqual([2, 3]);
  });

  it('filters by keyword against line item descriptions', () => {
    const pos = [po({ id: 1 }), po({ id: 2 })];
    const lineItemsByPoId = {
      1: [lineItem({ description: 'concrete mix' })],
      2: [lineItem({ description: 'timber framing' })],
    };
    const result = filterPurchaseOrders(pos, { ...emptyFilters, search: 'concrete' }, lineItemsByPoId);
    expect(result.map((p) => p.id)).toEqual([1]);
  });

  it('combines multiple filters with AND semantics', () => {
    const pos = [
      po({ id: 1, status: 'issued', supplierId: 1, issuedDate: '2026-02-10' }),
      po({ id: 2, status: 'issued', supplierId: 2, issuedDate: '2026-02-10' }),
    ];
    const result = filterPurchaseOrders(
      pos,
      { ...emptyFilters, statuses: ['issued'], supplierIds: [1] },
      {},
    );
    expect(result.map((p) => p.id)).toEqual([1]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/frontend/purchase-orders/filterPos.test.ts`
Expected: FAIL — `Cannot find module '@/purchase-orders/filterPos'` (or similar resolution error).

- [ ] **Step 3: Write the implementation**

Create `src/purchase-orders/filterPos.ts`:

```ts
import type { PurchaseOrder, POStatus, LineItem } from '@/types';

export interface POFilters {
  search: string;
  statuses: POStatus[];
  supplierIds: number[];
  dateFrom: string | null;
  dateTo: string | null;
}

export function filterPurchaseOrders(
  pos: PurchaseOrder[],
  filters: POFilters,
  lineItemsByPoId: Record<number, LineItem[]>,
): PurchaseOrder[] {
  const search = filters.search.trim().toLowerCase();

  return pos.filter((po) => {
    if (filters.statuses.length > 0 && !filters.statuses.includes(po.status)) {
      return false;
    }

    if (filters.supplierIds.length > 0) {
      if (po.supplierId === null || !filters.supplierIds.includes(po.supplierId)) {
        return false;
      }
    }

    if (filters.dateFrom || filters.dateTo) {
      if (!po.issuedDate) return false;
      if (filters.dateFrom && po.issuedDate < filters.dateFrom) return false;
      if (filters.dateTo && po.issuedDate > filters.dateTo) return false;
    }

    if (search) {
      const lineItemText = (lineItemsByPoId[po.id] ?? []).map((li) => li.description).join(' ');
      const haystack = [po.poNumber, po.notes, po.supplierInvoiceRef, lineItemText]
        .filter((v): v is string => Boolean(v))
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/frontend/purchase-orders/filterPos.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/purchase-orders/filterPos.ts tests/frontend/purchase-orders/filterPos.test.ts
git commit -m "feat: add filterPurchaseOrders pure function"
```

---

### Task 6: `POFilterBar` component

**Files:**
- Create: `src/purchase-orders/components/POFilterBar.tsx`

- [ ] **Step 1: Write the component**

Create `src/purchase-orders/components/POFilterBar.tsx`:

```tsx
import type { POFilters } from '../filterPos';
import type { POStatus, Supplier } from '@/types';

interface Props {
  filters: POFilters;
  onChange: (filters: POFilters) => void;
  suppliers: Supplier[];
  lineItemsError: string | null;
}

const statusOptions: { value: POStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'issued', label: 'Issued' },
  { value: 'partially_received', label: 'Partially Received' },
  { value: 'received', label: 'Received' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function activeFilterCount(filters: POFilters): number {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.statuses.length > 0) count += 1;
  if (filters.supplierIds.length > 0) count += 1;
  if (filters.dateFrom || filters.dateTo) count += 1;
  return count;
}

export function POFilterBar({ filters, onChange, suppliers, lineItemsError }: Props) {
  const toggleStatus = (status: POStatus) => {
    const statuses = filters.statuses.includes(status)
      ? filters.statuses.filter((s) => s !== status)
      : [...filters.statuses, status];
    onChange({ ...filters, statuses });
  };

  const toggleSupplier = (supplierId: number) => {
    const supplierIds = filters.supplierIds.includes(supplierId)
      ? filters.supplierIds.filter((id) => id !== supplierId)
      : [...filters.supplierIds, supplierId];
    onChange({ ...filters, supplierIds });
  };

  const clearFilters = () => {
    onChange({ search: '', statuses: [], supplierIds: [], dateFrom: null, dateTo: null });
  };

  return (
    <div className="table-toolbar filter-row">
      <div className="filter-group">
        <label className="filter-group-label">Keyword</label>
        <input
          className="search-input"
          placeholder="PO #, notes, invoice ref, line items…"
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
        />
        {lineItemsError && <div className="filter-inline-error">{lineItemsError}</div>}
      </div>

      <div className="filter-group">
        <label className="filter-group-label">Status</label>
        <div className="filter-checkbox-group">
          {statusOptions.map((opt) => (
            <label key={opt.value} className="filter-checkbox">
              <input
                type="checkbox"
                checked={filters.statuses.includes(opt.value)}
                onChange={() => toggleStatus(opt.value)}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <label className="filter-group-label">Supplier</label>
        <div className="filter-checkbox-group filter-checkbox-group-scroll">
          {suppliers.map((s) => (
            <label key={s.id} className="filter-checkbox">
              <input
                type="checkbox"
                checked={filters.supplierIds.includes(s.id)}
                onChange={() => toggleSupplier(s.id)}
              />
              {s.name}
            </label>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <label className="filter-group-label">Issued date</label>
        <div className="filter-date-range">
          <input
            className="form-input"
            type="date"
            value={filters.dateFrom ?? ''}
            onChange={(e) => onChange({ ...filters, dateFrom: e.target.value || null })}
          />
          <span>to</span>
          <input
            className="form-input"
            type="date"
            value={filters.dateTo ?? ''}
            onChange={(e) => onChange({ ...filters, dateTo: e.target.value || null })}
          />
        </div>
      </div>

      {activeFilterCount(filters) > 0 && (
        <button className="btn btn-ghost btn-sm" onClick={clearFilters}>
          Clear filters
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Build to verify it compiles**

Run: `npx tsc --noEmit`
Expected: no new type errors from this file (it isn't imported anywhere yet, but must still type-check standalone).

- [ ] **Step 3: Commit**

```bash
git add src/purchase-orders/components/POFilterBar.tsx
git commit -m "feat: add POFilterBar component"
```

---

### Task 7: Wire filters into `POListPage`

**Files:**
- Modify: `src/purchase-orders/components/POListPage.tsx`

- [ ] **Step 1: Update imports and add filter state**

In `src/purchase-orders/components/POListPage.tsx`, replace the import block (lines 1-11) with:

```tsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { jobsApi } from '@/jobs/api';
import { usePurchaseOrders } from '../hooks/usePurchaseOrders';
import { useSuppliers } from '@/suppliers/hooks/useSuppliers';
import { lineItemsApi } from '../api';
import { POForm } from './POForm';
import { POFilterBar, activeFilterCount } from './POFilterBar';
import { filterPurchaseOrders, type POFilters } from '../filterPos';
import { Modal } from '@/shared/components/Modal';
import { JobContextBanner } from '@/shared/components/JobContextBanner';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatCurrency } from '@/shared/components/CurrencyCell';
import type { Job, NewPurchaseOrder, LineItem } from '@/types';
```

Then, after the `EyeIcon` function (after line 20), add a `FilterIcon`:

```tsx
function FilterIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </svg>
  );
}
```

- [ ] **Step 2: Add filter state and lazy line-item loading**

Replace the state block:

```tsx
  const [job, setJob] = useState<Job | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const { pos, loading, error, createPO } = usePurchaseOrders(jobId);
  const { suppliers } = useSuppliers();
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
```

with:

```tsx
  const [job, setJob] = useState<Job | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const { pos, loading, error, createPO } = usePurchaseOrders(jobId);
  const { suppliers } = useSuppliers();
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<POFilters>({
    search: '',
    statuses: [],
    supplierIds: [],
    dateFrom: null,
    dateTo: null,
  });
  const [lineItemsByPoId, setLineItemsByPoId] = useState<Record<number, LineItem[]> | null>(null);
  const [lineItemsRequested, setLineItemsRequested] = useState(false);
  const [lineItemsError, setLineItemsError] = useState<string | null>(null);

  useEffect(() => {
    if (!filters.search.trim() || lineItemsRequested) return;
    setLineItemsRequested(true);
    lineItemsApi
      .listByJob(jobId)
      .then((items) => {
        const grouped: Record<number, LineItem[]> = {};
        for (const item of items) {
          (grouped[item.purchaseOrderId] ??= []).push(item);
        }
        setLineItemsByPoId(grouped);
        setLineItemsError(null);
      })
      .catch((e: unknown) => setLineItemsError(String(e)));
  }, [filters.search, jobId, lineItemsRequested]);

  useEffect(() => {
    setFilters({ search: '', statuses: [], supplierIds: [], dateFrom: null, dateTo: null });
    setLineItemsByPoId(null);
    setLineItemsRequested(false);
    setLineItemsError(null);
  }, [jobId]);

  const filteredPos = filterPurchaseOrders(pos, filters, lineItemsByPoId ?? {});
```

- [ ] **Step 3: Add the Filter button next to New PO**

Replace the `page-header` block:

```tsx
      <div className="page-header">
        <h1 className="page-title">Purchase Orders</h1>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          New PO
        </button>
      </div>
```

with:

```tsx
      <div className="page-header">
        <h1 className="page-title">Purchase Orders</h1>
        <div className="page-header-actions">
          <button className="btn btn-secondary" onClick={() => setShowFilters((v) => !v)}>
            <FilterIcon />
            Filter
            {activeFilterCount(filters) > 0 && (
              <span className="filter-badge">{activeFilterCount(filters)}</span>
            )}
          </button>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New PO
          </button>
        </div>
      </div>
```

- [ ] **Step 4: Render the filter row and switch the table to `filteredPos`**

Replace:

```tsx
      <div className="page-body">
        {error && <div className="error-msg">{error}</div>}
        <div className="table-container">
          {loading ? (
```

with:

```tsx
      <div className="page-body">
        {error && <div className="error-msg">{error}</div>}
        {showFilters && (
          <POFilterBar
            filters={filters}
            onChange={setFilters}
            suppliers={suppliers}
            lineItemsError={lineItemsError}
          />
        )}
        <div className="table-container">
          {loading ? (
```

Then replace every remaining reference to `pos` in the table body (the empty-state check and the `.map`) — the block currently reading:

```tsx
                {pos.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty-state">
                        <p>No purchase orders yet. Create your first PO above.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pos.map((po) => (
```

becomes:

```tsx
                {filteredPos.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty-state">
                        <p>
                          {pos.length === 0
                            ? 'No purchase orders yet. Create your first PO above.'
                            : 'No purchase orders match your filters.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredPos.map((po) => (
```

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/purchase-orders/components/POListPage.tsx
git commit -m "feat: wire PO filter bar into POListPage"
```

---

### Task 8: CSS for the filter row

**Files:**
- Modify: `src/styles.css`

- [ ] **Step 1: Add filter styles**

In `src/styles.css`, after the `.filter-select` rule (around line 118), add:

```css
/* PO filter row */
.page-header-actions { display: flex; align-items: center; gap: 8px; }
.filter-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: var(--accent); color: white; font-size: 11px; font-weight: 600; }
.filter-row { flex-wrap: wrap; align-items: flex-start; gap: 20px; }
.filter-group { display: flex; flex-direction: column; gap: 6px; }
.filter-group-label { font-size: 12px; font-weight: 600; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.02em; }
.filter-checkbox-group { display: flex; flex-wrap: wrap; gap: 8px 14px; max-width: 320px; }
.filter-checkbox-group-scroll { max-height: 96px; overflow-y: auto; flex-wrap: nowrap; flex-direction: column; }
.filter-checkbox { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-primary); cursor: pointer; }
.filter-date-range { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-secondary); }
.filter-inline-error { font-size: 12px; color: #b91c1c; max-width: 240px; }
```

- [ ] **Step 2: Commit**

```bash
git add src/styles.css
git commit -m "feat: style PO filter row"
```

---

### Task 9: Run full test suite and manual verification

**Files:** none (verification only)

- [ ] **Step 1: Run the full frontend test suite**

Run: `npx vitest run`
Expected: all tests pass, including the new `filterPos.test.ts` suite.

- [ ] **Step 2: Run the Rust build**

Run: `cd src-tauri && cargo build && cd ../mcp && cargo build`
Expected: both build with no errors.

- [ ] **Step 3: Manual smoke test in the running app**

Run: `npm run tauri dev`

1. Navigate to a job's Purchase Orders page.
2. Click "Filter" — the filter row appears with Keyword, Status, Supplier, and Issued Date fields, and "New PO" stays in place to its right.
3. Check a status checkbox — table narrows to matching POs, Filter button shows a badge count of 1.
4. Check a supplier checkbox alongside it — badge shows 2, table narrows further.
5. Set an issued-date range covering a known PO — badge shows 3, table narrows to just that PO.
6. Type a keyword matching a line item description (not the PO number) — badge shows 4, confirm the matching PO appears (verifies the lazy `list_line_items_by_job` fetch worked).
7. Click "Clear filters" — all filters reset, badge disappears, full list returns.
8. Filter down to zero results — confirm the empty state reads "No purchase orders match your filters."

- [ ] **Step 4: Update MCP docs if the smoke test surfaces anything notable**

Only if the manual test reveals something worth documenting beyond the existing blanket "purchase orders/line items ... all have 1:1 tools" statement in `docs/MCP.md` — otherwise no edit is needed for this straightforward 1:1 tool.
