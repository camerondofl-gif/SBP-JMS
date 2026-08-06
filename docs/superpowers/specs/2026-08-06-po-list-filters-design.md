# PO List Filters — Design

## Purpose

Let users filter the purchase order list (per job) by status, supplier, issued-date range, and keyword. A "Filter" button next to "New PO" toggles a filter row above the table.

## Backend

- New `#[tauri::command] list_line_items_by_job(job_id: i64) -> Result<Vec<LineItem>, String>` in `src-tauri/src/commands/purchase_orders.rs`, joining `line_items` to `purchase_orders` on `purchase_order_id` and filtering `po.job_id = ?1`. Follows the existing `row_to_line_item` mapper.
- Register the command in `src-tauri/src/commands/mod.rs` invoke handler list, alongside `list_line_items`.
- MCP: add a matching `#[tool] list_line_items_by_job` in `mcp/src/server.rs` (mirrors the existing `list_line_items` tool at line 279) and its input struct in `mcp/src/params.rs`. Update `docs/MCP.md`.

## Frontend API

- `src/purchase-orders/api.ts`: add `lineItemsApi.listByJob(jobId: number): Promise<LineItem[]>` calling `invoke('list_line_items_by_job', { jobId })`.

## Filter state & logic

- Filter state shape (owned in `POListPage`):
  ```ts
  interface POFilters {
    search: string;
    statuses: POStatus[];
    supplierIds: number[];
    dateFrom: string | null; // YYYY-MM-DD
    dateTo: string | null;
  }
  ```
- New pure function `filterPurchaseOrders(pos: PurchaseOrder[], filters: POFilters, lineItemsByPoId: Record<number, LineItem[]>): PurchaseOrder[]` in `src/purchase-orders/filterPos.ts`:
  - `statuses`: if non-empty, `po.status` must be included.
  - `supplierIds`: if non-empty, `po.supplierId` must be non-null and included.
  - `dateFrom`/`dateTo`: if set, `po.issuedDate` must be non-null and within range (inclusive). A PO with no issued date is excluded once either bound is set.
  - `search`: if non-empty (trimmed), case-insensitive substring match against the concatenation of `po.poNumber`, `po.notes`, `po.supplierInvoiceRef`, and any loaded line item descriptions for that PO (from `lineItemsByPoId[po.id]`).
- Unit tests in `tests/frontend/purchase-orders/filterPos.test.ts` covering each filter dimension independently and combined.

## Lazy line-item loading

- `POListPage` keeps `lineItemsByPoId: Record<number, LineItem[]> | null` (null = not yet loaded) and `lineItemsError: string | null`.
- When the keyword filter transitions from empty to non-empty (and line items haven't been loaded yet for this job), call `lineItemsApi.listByJob(jobId)`, group results by `purchaseOrderId`, and store. On failure, set `lineItemsError` and continue filtering with the other fields only (search still works against PO number/notes/invoice ref).
- Loaded data is cached for the lifetime of the page (not re-fetched on further keyword edits or job unless `jobId` changes).

## UI

- `page-header` wraps "Filter" and "New PO" in a flex container; Filter button uses the existing secondary/outline button style with a funnel icon, placed to the left of "New PO".
- Filter button shows a small numeric badge = count of active filter groups (keyword non-empty / any statuses / any suppliers / any date bound set — max 4). No badge when 0.
- New component `src/purchase-orders/components/POFilterBar.tsx`:
  - Props: `filters: POFilters`, `onChange: (filters: POFilters) => void`, `suppliers: Supplier[]`, `lineItemsError: string | null`.
  - Renders: keyword `<input>`, status checkboxes (5 fixed options: draft/issued/partially_received/received/cancelled — reuse `StatusBadge` labels/casing), supplier checkboxes in a scrollable `max-height` list, From/To `<input type="date">`, and a "Clear filters" button (visible only when any filter is active).
  - Rendered in `POListPage` between `page-header` and the table, in the same slot pattern as Jobs page's `table-toolbar`, only when toggled open.
- `POListPage` toggles a local `showFilters` boolean via the Filter button; the filter row's own open/closed state does not reset filter values.
- Table empty state: "No purchase orders match your filters." when `pos.length > 0 && filteredPos.length === 0`, vs. the existing "No purchase orders yet…" when `pos.length === 0`.

## Error handling

- `lineItemsError` renders as a small inline note near the filter row (not a blocking error), since the rest of the page remains usable.
- Existing `error` (PO list load failure) behavior is unchanged.

## Out of scope

- No persistence of filter state across navigation/reload.
- No server-side filtering — all filtering happens client-side on the already-loaded (small, per-job) PO list.
- No filtering by created date, only issued date.
