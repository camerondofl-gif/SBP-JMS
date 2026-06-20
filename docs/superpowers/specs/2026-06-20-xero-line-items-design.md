# Xero-Style Line Items Table with Undo/Redo

**Date:** 2026-06-20  
**Scope:** `PODetailPage` line items section only

## Summary

Replace the current mixed read/edit line items table with a fully editable spreadsheet where every row always shows input fields, there is always a blank entry row at the bottom, and Enter commits a row immediately to the database. Add undo/redo scoped to line item operations, triggered by Cmd+Z / Cmd+Y (Mac) and Ctrl+Z / Ctrl+Y (Windows).

---

## 1. Table Structure

**Columns:** Description | Qty | Unit | Unit Price | Line Total | 🗑

- Every row (existing + new blank) always renders `<input>` fields — no static text display mode.
- The last row is always a blank entry row with no database id yet.
- The "Add Line" button is removed; the blank row replaces it.
- The "Received Qty" column is removed from this table and stays in the separate receipt card below (no change to that section or the "Save Receipt" button).

---

## 2. State Architecture

```typescript
interface EditableRow {
  description: string;
  quantity: string;   // string to keep inputs controlled
  unitPrice: string;
  unit: string;
}

// Keyed by saved line item id
rowValues: Record<number, EditableRow>

// Always-present blank row at the bottom
newRow: EditableRow  // reset to empty after successful add

// Rows currently saving — inputs disabled, spinner shown
savingIds: Set<number | 'new'>
```

**Sync:** On mount and after every refetch, `rowValues` is initialised from `lineItems`. Rows not currently in `savingIds` are updated from server data (prevents overwriting in-progress edits).

**Dirty detection:** A row is dirty if its `rowValues[id]` differs from its corresponding `lineItems` entry. Only dirty rows trigger an API call on Enter or blur.

---

## 3. Focus & Keyboard Behaviour

**Refs:** 2D array `inputRefs[rowIndex][colIndex]`. Cols: 0=description, 1=qty, 2=unit, 3=unitPrice. Rows: 0..n-1 for saved items, n for the blank new row.

| Key | Behaviour |
|-----|-----------|
| Tab | Next field in same row. On col 3 (last), move to col 0 of next row (or blank row). Shift+Tab reverses. Tab off the blank row's last field follows normal browser tab order. |
| Enter | Save current row if dirty (or create if new row with non-empty description), then focus col 0 of the next row. Enter on empty new row does nothing. |
| Escape | Revert current row's `rowValues` to server values (no API call). On new row, clear all fields. |

**Blur save:** When focus leaves a row entirely (not just moving between its own fields), if dirty, save. Catches the case where a user edits then clicks elsewhere without pressing Enter.

---

## 4. Undo/Redo

### Operation types

```typescript
type LineItemOp =
  | { type: 'add';    lineItem: LineItem }
  | { type: 'delete'; lineItem: LineItem }
  | { type: 'edit';   id: number; before: EditableRow; after: EditableRow }
```

### Stacks

`undoStack: LineItemOp[]` and `redoStack: LineItemOp[]`.

Any new user action (save or delete) pushes to `undoStack` and clears `redoStack`.

### Undo (Cmd/Ctrl+Z)

| Op type | Inverse action |
|---------|---------------|
| `add` | `deleteLineItem(lineItem.id)` |
| `delete` | `addLineItem(lineItem fields)` — gets a new id, functionally equivalent |
| `edit` | `updateLineItem(id, before)` |

### Redo (Cmd/Ctrl+Y)

Re-applies the original operation (inverse of undo).

### Execution

Each undo/redo hits the API then calls `refetch`. While in flight, further Cmd+Z / Cmd+Y are ignored. On completion the operation moves between stacks.

### Keyboard listener

Single `keydown` listener in a `useEffect` on `PODetailPage`. Checks `(e.metaKey || e.ctrlKey) && e.key === 'z'` for undo, `(e.metaKey || e.ctrlKey) && e.key === 'y'` for redo. Calls `e.preventDefault()` to suppress browser defaults.

---

## 5. Error Handling

| Scenario | Behaviour |
|----------|-----------|
| Row save fails (Enter/blur) | Row stays in edited state; red border + inline error below the row. User corrects and retries, or presses Escape to revert. |
| Undo/redo API call fails | Operation left on its original stack (not consumed). Dismissible error banner at top of line items table. |
| Concurrent edit guard | While a row is in `savingIds`, its inputs are disabled and Enter/Tab are ignored for that row. |

---

## 6. Files Changed

- `src/purchase-orders/components/PODetailPage.tsx` — primary change (line items section rework, undo/redo listener)
- No Rust, migration, or API changes required — all existing commands (`update_line_item`, `create_line_item`, `delete_line_item`) are sufficient.
