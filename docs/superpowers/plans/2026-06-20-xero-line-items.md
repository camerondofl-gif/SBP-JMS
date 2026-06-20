# Xero-Style Line Items with Undo/Redo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the PO detail page's line items table with a fully editable spreadsheet where every row always shows input fields, a blank entry row is always present at the bottom, Enter commits a row immediately to SQLite, and Cmd/Ctrl+Z/Y undo/redo line item operations.

**Architecture:** Two new hooks (`useLineItemHistory` for undo/redo stacks, `useEditableRows` for controlled row state) are wired into `PODetailPage`. The table renders all rows as `<input>` fields at all times. A 2D ref array drives Tab/Enter focus management. The Received Qty column moves to a separate card below (already exists, no layout change needed — just remove it from the line items table).

**Tech Stack:** React 18, TypeScript 5, Vitest, @testing-library/react v16 (`renderHook` + `act`), existing Tauri IPC commands (no Rust changes).

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/purchase-orders/hooks/useLineItemHistory.ts` | Undo/redo stacks + `LineItemOp` type |
| Create | `src/purchase-orders/hooks/useEditableRows.ts` | Controlled row state, sync from server, dirty detection |
| Modify | `src/purchase-orders/components/PODetailPage.tsx` | Wire hooks, render spreadsheet table, keyboard listener |
| Create | `tests/frontend/purchase-orders/useLineItemHistory.test.ts` | Unit tests for history hook |
| Create | `tests/frontend/purchase-orders/useEditableRows.test.ts` | Unit tests for editable rows hook |

---

## Task 1: `useLineItemHistory` hook

**Files:**
- Create: `src/purchase-orders/hooks/useLineItemHistory.ts`
- Create: `tests/frontend/purchase-orders/useLineItemHistory.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `tests/frontend/purchase-orders/useLineItemHistory.test.ts`:

```typescript
import { renderHook, act } from '@testing-library/react';
import { useLineItemHistory } from '@/purchase-orders/hooks/useLineItemHistory';
import type { LineItemOp } from '@/purchase-orders/hooks/useLineItemHistory';

const addOp: LineItemOp = {
  type: 'add',
  lineItem: {
    id: 1, purchaseOrderId: 10, description: 'Timber', quantity: 10,
    unitPrice: 5.5, unit: 'ea', costCodeId: null, receivedQuantity: 0,
  },
};

const editOp: LineItemOp = {
  type: 'edit',
  id: 1,
  before: { description: 'Timber', quantity: '10', unitPrice: '5.50', unit: 'ea' },
  after:  { description: 'Timber 90x45', quantity: '10', unitPrice: '5.50', unit: 'ea' },
};

describe('useLineItemHistory', () => {
  it('starts with empty stacks', () => {
    const { result } = renderHook(() => useLineItemHistory());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it('push makes canUndo true and clears redo', () => {
    const { result } = renderHook(() => useLineItemHistory());
    act(() => result.current.push(addOp));
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });

  it('push clears redo stack', () => {
    const { result } = renderHook(() => useLineItemHistory());
    act(() => result.current.push(addOp));
    act(() => result.current.commitUndo());
    expect(result.current.canRedo).toBe(true);
    act(() => result.current.push(editOp));
    expect(result.current.canRedo).toBe(false);
  });

  it('peekUndo returns last pushed op without consuming it', () => {
    const { result } = renderHook(() => useLineItemHistory());
    act(() => result.current.push(addOp));
    act(() => result.current.push(editOp));
    expect(result.current.peekUndo()).toEqual(editOp);
    expect(result.current.canUndo).toBe(true); // not consumed
  });

  it('commitUndo moves op from undoStack to redoStack', () => {
    const { result } = renderHook(() => useLineItemHistory());
    act(() => result.current.push(addOp));
    act(() => result.current.commitUndo());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
    expect(result.current.peekRedo()).toEqual(addOp);
  });

  it('commitRedo moves op from redoStack to undoStack', () => {
    const { result } = renderHook(() => useLineItemHistory());
    act(() => result.current.push(addOp));
    act(() => result.current.commitUndo());
    act(() => result.current.commitRedo());
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.peekUndo()).toEqual(addOp);
  });

  it('peekUndo returns undefined when stack is empty', () => {
    const { result } = renderHook(() => useLineItemHistory());
    expect(result.current.peekUndo()).toBeUndefined();
  });

  it('commitUndo on empty stack does nothing', () => {
    const { result } = renderHook(() => useLineItemHistory());
    act(() => result.current.commitUndo());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd "/Users/cameronoflaherty/Desktop/Claude Code/Projects/SBP-JMS"
pnpm test -- tests/frontend/purchase-orders/useLineItemHistory.test.ts
```

Expected: fails with "Cannot find module" or similar.

- [ ] **Step 3: Implement `useLineItemHistory`**

Create `src/purchase-orders/hooks/useLineItemHistory.ts`:

```typescript
import { useReducer } from 'react';
import type { LineItem } from '@/types';
import type { EditableRow } from './useEditableRows';

export type LineItemOp =
  | { type: 'add';    lineItem: LineItem }
  | { type: 'delete'; lineItem: LineItem }
  | { type: 'edit';   id: number; before: EditableRow; after: EditableRow };

interface HistoryState {
  undoStack: LineItemOp[];
  redoStack: LineItemOp[];
}

type HistoryAction =
  | { type: 'push'; op: LineItemOp }
  | { type: 'commit_undo' }
  | { type: 'commit_redo' };

function reducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'push':
      return { undoStack: [...state.undoStack, action.op], redoStack: [] };
    case 'commit_undo': {
      if (state.undoStack.length === 0) return state;
      const op = state.undoStack[state.undoStack.length - 1];
      return {
        undoStack: state.undoStack.slice(0, -1),
        redoStack: [...state.redoStack, op],
      };
    }
    case 'commit_redo': {
      if (state.redoStack.length === 0) return state;
      const op = state.redoStack[state.redoStack.length - 1];
      return {
        redoStack: state.redoStack.slice(0, -1),
        undoStack: [...state.undoStack, op],
      };
    }
  }
}

export function useLineItemHistory() {
  const [state, dispatch] = useReducer(reducer, { undoStack: [], redoStack: [] });

  return {
    canUndo: state.undoStack.length > 0,
    canRedo: state.redoStack.length > 0,
    peekUndo: () => state.undoStack[state.undoStack.length - 1] as LineItemOp | undefined,
    peekRedo: () => state.redoStack[state.redoStack.length - 1] as LineItemOp | undefined,
    push:        (op: LineItemOp) => dispatch({ type: 'push', op }),
    commitUndo:  () => dispatch({ type: 'commit_undo' }),
    commitRedo:  () => dispatch({ type: 'commit_redo' }),
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test -- tests/frontend/purchase-orders/useLineItemHistory.test.ts
```

Expected: all 8 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/purchase-orders/hooks/useLineItemHistory.ts \
        tests/frontend/purchase-orders/useLineItemHistory.test.ts
git commit -m "feat: add useLineItemHistory hook with undo/redo stacks"
```

---

## Task 2: `useEditableRows` hook

**Files:**
- Create: `src/purchase-orders/hooks/useEditableRows.ts`
- Create: `tests/frontend/purchase-orders/useEditableRows.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `tests/frontend/purchase-orders/useEditableRows.test.ts`:

```typescript
import { renderHook, act } from '@testing-library/react';
import {
  useEditableRows,
  lineItemToRow,
  isDirtyRow,
  EMPTY_ROW,
} from '@/purchase-orders/hooks/useEditableRows';
import type { LineItem } from '@/types';

const li1: LineItem = {
  id: 1, purchaseOrderId: 10, description: 'Timber', quantity: 10,
  unitPrice: 5.5, unit: 'ea', costCodeId: null, receivedQuantity: 0,
};
const li2: LineItem = {
  id: 2, purchaseOrderId: 10, description: 'Nails', quantity: 100,
  unitPrice: 0.1, unit: 'box', costCodeId: null, receivedQuantity: 0,
};

describe('lineItemToRow', () => {
  it('converts LineItem to EditableRow', () => {
    expect(lineItemToRow(li1)).toEqual({
      description: 'Timber',
      quantity: '10',
      unitPrice: '5.5',
      unit: 'ea',
    });
  });

  it('converts null unit to empty string', () => {
    expect(lineItemToRow({ ...li1, unit: null }).unit).toBe('');
  });
});

describe('isDirtyRow', () => {
  it('returns false when row matches lineItem', () => {
    expect(isDirtyRow(lineItemToRow(li1), li1)).toBe(false);
  });

  it('returns true when description differs', () => {
    expect(isDirtyRow({ ...lineItemToRow(li1), description: 'Changed' }, li1)).toBe(true);
  });

  it('returns true when quantity differs', () => {
    expect(isDirtyRow({ ...lineItemToRow(li1), quantity: '20' }, li1)).toBe(true);
  });

  it('treats "5.50" and 5.5 as not dirty', () => {
    expect(isDirtyRow({ ...lineItemToRow(li1), unitPrice: '5.50' }, li1)).toBe(false);
  });
});

describe('useEditableRows', () => {
  it('initialises rowValues from lineItems', () => {
    const { result } = renderHook(() => useEditableRows([li1, li2]));
    expect(result.current.rowValues[1]).toEqual(lineItemToRow(li1));
    expect(result.current.rowValues[2]).toEqual(lineItemToRow(li2));
  });

  it('newRow starts as EMPTY_ROW', () => {
    const { result } = renderHook(() => useEditableRows([]));
    expect(result.current.newRow).toEqual(EMPTY_ROW);
  });

  it('setRowField updates a single field', () => {
    const { result } = renderHook(() => useEditableRows([li1]));
    act(() => result.current.setRowField(1, 'description', 'Updated'));
    expect(result.current.rowValues[1].description).toBe('Updated');
  });

  it('setNewRowField updates a single field on newRow', () => {
    const { result } = renderHook(() => useEditableRows([]));
    act(() => result.current.setNewRowField('description', 'New Item'));
    expect(result.current.newRow.description).toBe('New Item');
  });

  it('isDirty returns false for untouched rows', () => {
    const { result } = renderHook(() => useEditableRows([li1]));
    expect(result.current.isDirty(1)).toBe(false);
  });

  it('isDirty returns true after setRowField', () => {
    const { result } = renderHook(() => useEditableRows([li1]));
    act(() => result.current.setRowField(1, 'description', 'Changed'));
    expect(result.current.isDirty(1)).toBe(true);
  });

  it('revertRow restores original values', () => {
    const { result } = renderHook(() => useEditableRows([li1]));
    act(() => result.current.setRowField(1, 'description', 'Changed'));
    act(() => result.current.revertRow(1, [li1]));
    expect(result.current.rowValues[1].description).toBe('Timber');
  });

  it('resetNewRow clears to EMPTY_ROW', () => {
    const { result } = renderHook(() => useEditableRows([]));
    act(() => result.current.setNewRowField('description', 'Something'));
    act(() => result.current.resetNewRow());
    expect(result.current.newRow).toEqual(EMPTY_ROW);
  });

  it('re-syncs rows from new lineItems on update', () => {
    const { result, rerender } = renderHook(
      ({ items }) => useEditableRows(items),
      { initialProps: { items: [li1] } }
    );
    rerender({ items: [{ ...li1, description: 'Updated from server' }] });
    expect(result.current.rowValues[1].description).toBe('Updated from server');
  });

  it('removes deleted lineItems from rowValues', () => {
    const { result, rerender } = renderHook(
      ({ items }) => useEditableRows(items),
      { initialProps: { items: [li1, li2] } }
    );
    rerender({ items: [li2] });
    expect(result.current.rowValues[1]).toBeUndefined();
    expect(result.current.rowValues[2]).toBeDefined();
  });

  it('markSaving and unmarkSaving toggle savingIds', () => {
    const { result } = renderHook(() => useEditableRows([li1]));
    act(() => result.current.markSaving(1));
    expect(result.current.savingIds.has(1)).toBe(true);
    act(() => result.current.unmarkSaving(1));
    expect(result.current.savingIds.has(1)).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test -- tests/frontend/purchase-orders/useEditableRows.test.ts
```

Expected: fails with "Cannot find module".

- [ ] **Step 3: Implement `useEditableRows`**

Create `src/purchase-orders/hooks/useEditableRows.ts`:

```typescript
import { useState, useEffect } from 'react';
import type { LineItem } from '@/types';

export interface EditableRow {
  description: string;
  quantity: string;
  unitPrice: string;
  unit: string;
}

export const EMPTY_ROW: EditableRow = {
  description: '',
  quantity: '1',
  unitPrice: '0.00',
  unit: '',
};

export function lineItemToRow(li: LineItem): EditableRow {
  return {
    description: li.description,
    quantity: String(li.quantity),
    unitPrice: String(li.unitPrice),
    unit: li.unit ?? '',
  };
}

export function isDirtyRow(row: EditableRow, li: LineItem): boolean {
  return (
    row.description !== li.description ||
    parseFloat(row.quantity) !== li.quantity ||
    parseFloat(row.unitPrice) !== li.unitPrice ||
    (row.unit || null) !== li.unit
  );
}

export function useEditableRows(lineItems: LineItem[]) {
  const [rowValues, setRowValues] = useState<Record<number, EditableRow>>({});
  const [newRow, setNewRow] = useState<EditableRow>(EMPTY_ROW);
  const [savingIds, setSavingIds] = useState<Set<number | 'new'>>(new Set());

  // Sync all non-saving rows from server whenever lineItems changes.
  // Note: rows currently in savingIds keep their in-progress values
  // to avoid overwriting an edit that is mid-flight.
  useEffect(() => {
    setRowValues(prev => {
      const next: Record<number, EditableRow> = {};
      for (const li of lineItems) {
        next[li.id] = savingIds.has(li.id)
          ? (prev[li.id] ?? lineItemToRow(li))
          : lineItemToRow(li);
      }
      return next;
    });
    // savingIds deliberately omitted — we only want to re-sync on server data changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineItems]);

  const setRowField = (id: number, field: keyof EditableRow, value: string) => {
    setRowValues(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  };

  const setNewRowField = (field: keyof EditableRow, value: string) => {
    setNewRow(prev => ({ ...prev, [field]: value }));
  };

  const revertRow = (id: number, currentLineItems: LineItem[]) => {
    const li = currentLineItems.find(l => l.id === id);
    if (!li) return;
    setRowValues(prev => ({ ...prev, [id]: lineItemToRow(li) }));
  };

  const resetNewRow = () => setNewRow(EMPTY_ROW);

  const markSaving = (id: number | 'new') =>
    setSavingIds(prev => new Set(prev).add(id));

  const unmarkSaving = (id: number | 'new') =>
    setSavingIds(prev => { const s = new Set(prev); s.delete(id); return s; });

  const isDirty = (id: number): boolean => {
    const li = lineItems.find(l => l.id === id);
    const row = rowValues[id];
    if (!li || !row) return false;
    return isDirtyRow(row, li);
  };

  return {
    rowValues,
    newRow,
    savingIds,
    setRowField,
    setNewRowField,
    revertRow,
    resetNewRow,
    markSaving,
    unmarkSaving,
    isDirty,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test -- tests/frontend/purchase-orders/useEditableRows.test.ts
```

Expected: all 14 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/purchase-orders/hooks/useEditableRows.ts \
        tests/frontend/purchase-orders/useEditableRows.test.ts
git commit -m "feat: add useEditableRows hook for controlled spreadsheet row state"
```

---

## Task 3: Rewrite `PODetailPage` line items section

**Files:**
- Modify: `src/purchase-orders/components/PODetailPage.tsx`

This task rewrites the line items section of the page. The PO header card, edit modal, cancel button, and received-qty card are **unchanged** — only the line items table is replaced.

- [ ] **Step 1: Replace the file content**

Overwrite `src/purchase-orders/components/PODetailPage.tsx` with:

```typescript
import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { jobsApi } from '@/jobs/api';
import { usePurchaseOrderDetail } from '../hooks/usePurchaseOrders';
import { purchaseOrdersApi, lineItemsApi } from '../api';
import { useSuppliers } from '@/suppliers/hooks/useSuppliers';
import { useEditableRows, lineItemToRow, EMPTY_ROW } from '../hooks/useEditableRows';
import { useLineItemHistory } from '../hooks/useLineItemHistory';
import { JobContextBanner } from '@/shared/components/JobContextBanner';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { formatCurrency } from '@/shared/components/CurrencyCell';
import { Modal } from '@/shared/components/Modal';
import { POForm } from './POForm';
import type { Job, NewPurchaseOrder } from '@/types';

const COLS = 4; // description, qty, unit, unitPrice

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

export function PODetailPage() {
  const { id, poId } = useParams<{ id: string; poId: string }>();
  const jobId = parseInt(id!, 10);
  const poIdNum = parseInt(poId!, 10);

  const [job, setJob] = useState<Job | null>(null);
  const { po, lineItems, loading, error, deleteLineItem, refetch } =
    usePurchaseOrderDetail(poIdNum);
  const { suppliers } = useSuppliers();

  // Xero-style editable rows state
  const {
    rowValues, newRow, savingIds,
    setRowField, setNewRowField,
    revertRow, resetNewRow, markSaving, unmarkSaving, isDirty,
  } = useEditableRows(lineItems);

  // Undo / redo history
  const { canUndo, canRedo, peekUndo, peekRedo, push, commitUndo, commitRedo } =
    useLineItemHistory();

  // Row-level save errors
  const [rowErrors, setRowErrors] = useState<Record<number | 'new', string>>({});
  const setRowError = (id: number | 'new', msg: string) =>
    setRowErrors(prev => ({ ...prev, [id]: msg }));
  const clearRowError = (id: number | 'new') =>
    setRowErrors(prev => { const n = { ...prev }; delete n[id]; return n; });

  // Undo / redo state
  const [historyProcessing, setHistoryProcessing] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Received qtys (separate section, unchanged)
  const [receivedQtys, setReceivedQtys] = useState<Record<number, string>>({});
  const [savingReceipt, setSavingReceipt] = useState(false);

  // PO header edit modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Cancel confirmation
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // 2D ref array: inputRefs[rowIndex][colIndex]
  // rowIndex 0..n-1 = saved items, rowIndex n = blank new row
  const inputRefs = useRef<(HTMLInputElement | null)[][]>([]);
  const newRowDescRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    jobsApi.get(jobId).then(setJob).catch(() => {});
  }, [jobId]);

  useEffect(() => {
    const map: Record<number, string> = {};
    lineItems.forEach(li => { map[li.id] = String(li.receivedQuantity); });
    setReceivedQtys(map);
  }, [lineItems]);

  const supplierName = (supplierId: number | null) => {
    if (!supplierId) return '—';
    return suppliers.find(s => s.id === supplierId)?.name ?? `Supplier #${supplierId}`;
  };

  const focusCell = (rowIndex: number, colIndex: number) => {
    if (rowIndex === lineItems.length) {
      // Focus the blank new row
      newRowDescRef.current?.focus();
      return;
    }
    inputRefs.current[rowIndex]?.[colIndex]?.focus();
  };

  // --- Save existing row ---
  const handleSaveRow = useCallback(async (id: number) => {
    if (!isDirty(id)) return;
    const li = lineItems.find(l => l.id === id);
    const row = rowValues[id];
    if (!li || !row) return;

    const before = lineItemToRow(li);
    clearRowError(id);
    markSaving(id);
    try {
      await lineItemsApi.update(id, {
        purchaseOrderId: li.purchaseOrderId,
        description: row.description,
        quantity: parseFloat(row.quantity) || 0,
        unitPrice: parseFloat(row.unitPrice) || 0,
        unit: row.unit || null,
        costCodeId: li.costCodeId,
        receivedQuantity: li.receivedQuantity,
      });
      push({ type: 'edit', id, before, after: row });
      await refetch();
    } catch (e) {
      setRowError(id, String(e));
    } finally {
      unmarkSaving(id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineItems, rowValues, isDirty]);

  // --- Save new row ---
  const handleSaveNewRow = useCallback(async () => {
    if (!newRow.description.trim()) return;
    clearRowError('new');
    markSaving('new');
    try {
      const created = await lineItemsApi.create({
        purchaseOrderId: poIdNum,
        description: newRow.description,
        quantity: parseFloat(newRow.quantity) || 0,
        unitPrice: parseFloat(newRow.unitPrice) || 0,
        unit: newRow.unit || null,
        costCodeId: null,
        receivedQuantity: 0,
      });
      push({ type: 'add', lineItem: created });
      resetNewRow();
      await refetch();
      // After refetch, focus blank row description
      requestAnimationFrame(() => newRowDescRef.current?.focus());
    } catch (e) {
      setRowError('new', String(e));
    } finally {
      unmarkSaving('new');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newRow, poIdNum]);

  // --- Delete a line item ---
  const handleDeleteLine = async (id: number) => {
    const li = lineItems.find(l => l.id === id);
    if (!li) return;
    try {
      await lineItemsApi.delete(id);
      push({ type: 'delete', lineItem: li });
      await refetch();
    } catch (e) {
      setRowError(id, String(e));
    }
  };

  // --- Undo ---
  const handleUndoRef = useRef<() => Promise<void>>(async () => {});
  const handleRedoRef = useRef<() => Promise<void>>(async () => {});

  const handleUndo = useCallback(async () => {
    if (historyProcessing || !canUndo) return;
    const op = peekUndo();
    if (!op) return;
    setHistoryProcessing(true);
    setHistoryError(null);
    try {
      if (op.type === 'add') {
        await lineItemsApi.delete(op.lineItem.id);
      } else if (op.type === 'delete') {
        await lineItemsApi.create({
          purchaseOrderId: poIdNum,
          description: op.lineItem.description,
          quantity: op.lineItem.quantity,
          unitPrice: op.lineItem.unitPrice,
          unit: op.lineItem.unit,
          costCodeId: op.lineItem.costCodeId,
          receivedQuantity: op.lineItem.receivedQuantity,
        });
      } else if (op.type === 'edit') {
        const current = lineItems.find(l => l.id === op.id);
        if (current) {
          await lineItemsApi.update(op.id, {
            purchaseOrderId: current.purchaseOrderId,
            description: op.before.description,
            quantity: parseFloat(op.before.quantity) || 0,
            unitPrice: parseFloat(op.before.unitPrice) || 0,
            unit: op.before.unit || null,
            costCodeId: current.costCodeId,
            receivedQuantity: current.receivedQuantity,
          });
        }
      }
      commitUndo();
      await refetch();
    } catch (e) {
      setHistoryError(String(e));
    } finally {
      setHistoryProcessing(false);
    }
  }, [historyProcessing, canUndo, peekUndo, lineItems, poIdNum, commitUndo, refetch]);

  // --- Redo ---
  const handleRedo = useCallback(async () => {
    if (historyProcessing || !canRedo) return;
    const op = peekRedo();
    if (!op) return;
    setHistoryProcessing(true);
    setHistoryError(null);
    try {
      if (op.type === 'add') {
        await lineItemsApi.create({
          purchaseOrderId: poIdNum,
          description: op.lineItem.description,
          quantity: op.lineItem.quantity,
          unitPrice: op.lineItem.unitPrice,
          unit: op.lineItem.unit,
          costCodeId: op.lineItem.costCodeId,
          receivedQuantity: op.lineItem.receivedQuantity,
        });
      } else if (op.type === 'delete') {
        await lineItemsApi.delete(op.lineItem.id);
      } else if (op.type === 'edit') {
        const current = lineItems.find(l => l.id === op.id);
        if (current) {
          await lineItemsApi.update(op.id, {
            purchaseOrderId: current.purchaseOrderId,
            description: op.after.description,
            quantity: parseFloat(op.after.quantity) || 0,
            unitPrice: parseFloat(op.after.unitPrice) || 0,
            unit: op.after.unit || null,
            costCodeId: current.costCodeId,
            receivedQuantity: current.receivedQuantity,
          });
        }
      }
      commitRedo();
      await refetch();
    } catch (e) {
      setHistoryError(String(e));
    } finally {
      setHistoryProcessing(false);
    }
  }, [historyProcessing, canRedo, peekRedo, lineItems, poIdNum, commitRedo, refetch]);

  // Keep refs current so the keydown listener is never stale
  handleUndoRef.current = handleUndo;
  handleRedoRef.current = handleRedo;

  // Keyboard listener for Cmd/Ctrl+Z and Cmd/Ctrl+Y
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void handleUndoRef.current();
      } else if (e.key === 'y') {
        e.preventDefault();
        void handleRedoRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // --- Per-cell keyboard handler ---
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number,
    id: number | 'new',
  ) => {
    if (e.key === 'Tab') {
      if (!e.shiftKey && colIndex === COLS - 1) {
        e.preventDefault();
        focusCell(rowIndex + 1, 0);
      } else if (e.shiftKey && colIndex === 0 && rowIndex > 0) {
        e.preventDefault();
        focusCell(rowIndex - 1, COLS - 1);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (id === 'new') {
        void handleSaveNewRow();
      } else {
        void handleSaveRow(id as number).then(() => {
          focusCell(rowIndex + 1, 0);
        });
      }
    } else if (e.key === 'Escape') {
      if (id === 'new') {
        resetNewRow();
      } else {
        revertRow(id as number, lineItems);
      }
    }
  };

  // --- Blur save (focus left the row entirely) ---
  const handleRowBlur = (rowIndex: number, id: number) => {
    setTimeout(() => {
      const focused = document.activeElement;
      const rowInputs = inputRefs.current[rowIndex] ?? [];
      const stillInRow = rowInputs.some(input => input === focused);
      if (!stillInRow && isDirty(id)) {
        void handleSaveRow(id);
      }
    }, 0);
  };

  const handleNewRowBlur = (rowIndex: number) => {
    setTimeout(() => {
      const focused = document.activeElement;
      const rowInputs = inputRefs.current[rowIndex] ?? [];
      const isNewRowDesc = focused === newRowDescRef.current;
      const stillInRow = rowInputs.some(input => input === focused) || isNewRowDesc;
      if (!stillInRow && newRow.description.trim()) {
        void handleSaveNewRow();
      }
    }, 0);
  };

  // --- Received qty handlers (separate section) ---
  const handleSaveReceipt = async () => {
    setSavingReceipt(true);
    try {
      await Promise.all(
        lineItems.map(li =>
          lineItemsApi.update(li.id, {
            purchaseOrderId: li.purchaseOrderId,
            description: li.description,
            quantity: li.quantity,
            unitPrice: li.unitPrice,
            unit: li.unit,
            costCodeId: li.costCodeId,
            receivedQuantity: parseFloat(receivedQtys[li.id] ?? '0') || 0,
          })
        )
      );
      await refetch();
    } finally {
      setSavingReceipt(false);
    }
  };

  // --- PO header edit ---
  const handleEditPO = async (values: NewPurchaseOrder) => {
    if (!po) return;
    setEditSaving(true);
    setEditError(null);
    try {
      await purchaseOrdersApi.update(po.id, values);
      setShowEditModal(false);
      await refetch();
    } catch (e) {
      setEditError(String(e));
    } finally {
      setEditSaving(false);
    }
  };

  // --- Cancel PO ---
  const handleCancelPO = async () => {
    if (!po) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await purchaseOrdersApi.update(po.id, {
        jobId: po.jobId,
        poNumber: po.poNumber,
        supplierId: po.supplierId,
        status: 'cancelled',
        issuedDate: po.issuedDate,
        notes: po.notes,
      });
      setConfirmCancel(false);
      await refetch();
    } catch (e) {
      setCancelError(String(e));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) return <div className="loading">Loading purchase order…</div>;
  if (error) return <div className="error-msg" style={{ margin: 24 }}>{error}</div>;
  if (!po) return <div className="error-msg" style={{ margin: 24 }}>Purchase order not found.</div>;

  const total = lineItems.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0);
  const canEdit = po.status !== 'cancelled';

  // Build ref setter for a given [rowIndex][colIndex]
  const setInputRef = (rowIndex: number, colIndex: number) =>
    (el: HTMLInputElement | null) => {
      if (!inputRefs.current[rowIndex]) inputRefs.current[rowIndex] = [];
      inputRefs.current[rowIndex][colIndex] = el;
    };

  return (
    <>
      {job && <JobContextBanner job={job} />}

      {/* Page header */}
      <div className="page-header">
        <h1 className="page-title">{po.poNumber}</h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {canEdit && (
            <button className="btn btn-secondary" onClick={() => setShowEditModal(true)}>
              <PencilIcon /> Edit PO
            </button>
          )}
          {canEdit && !confirmCancel && (
            <button className="btn btn-danger" onClick={() => setConfirmCancel(true)}>
              Cancel PO
            </button>
          )}
          {canEdit && confirmCancel && (
            <>
              <span style={{ fontSize: 13, color: '#64748b' }}>Cancel this PO?</span>
              <button
                className="btn btn-danger"
                onClick={() => { void handleCancelPO(); }}
                disabled={cancelling}
              >
                {cancelling ? 'Cancelling…' : 'Yes, Cancel'}
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => { setConfirmCancel(false); setCancelError(null); }}
                disabled={cancelling}
              >
                Never Mind
              </button>
            </>
          )}
        </div>
      </div>

      {cancelError && <div className="error-msg" style={{ margin: '0 32px' }}>{cancelError}</div>}

      <div className="page-body">
        {/* PO Header Card */}
        <div className="po-header-card">
          <div className="po-header-grid">
            <div className="po-header-field">
              <label>Status</label>
              <p><StatusBadge status={po.status} /></p>
            </div>
            <div className="po-header-field">
              <label>Supplier</label>
              <p>{supplierName(po.supplierId)}</p>
            </div>
            <div className="po-header-field">
              <label>Issued Date</label>
              <p>{po.issuedDate ?? '—'}</p>
            </div>
            <div className="po-header-field" style={{ marginTop: 16 }}>
              <label>Total Value</label>
              <p style={{ fontSize: 18, fontWeight: 700, color: '#f97316' }}>{formatCurrency(total)}</p>
            </div>
            {po.notes && (
              <div className="po-header-field" style={{ marginTop: 16, gridColumn: '2 / -1' }}>
                <label>Notes</label>
                <p style={{ whiteSpace: 'pre-wrap' }}>{po.notes}</p>
              </div>
            )}
          </div>
        </div>

        {/* Undo/redo error banner */}
        {historyError && (
          <div className="error-msg" style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between' }}>
            <span>{historyError}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setHistoryError(null)}>✕</button>
          </div>
        )}

        {/* Undo/redo hint */}
        {(canUndo || canRedo) && (
          <div style={{ marginBottom: 8, fontSize: 12, color: '#94a3b8', display: 'flex', gap: 12 }}>
            <span style={{ opacity: canUndo ? 1 : 0.4 }}>⌘Z undo</span>
            <span style={{ opacity: canRedo ? 1 : 0.4 }}>⌘Y redo</span>
          </div>
        )}

        {/* Line Items — spreadsheet style */}
        <div className="table-container">
          <div className="table-toolbar">
            <span style={{ fontWeight: 600, fontSize: 14, color: '#0f172a' }}>Line Items</span>
          </div>
          <table className="line-items-table">
            <thead>
              <tr>
                <th>Description</th>
                <th style={{ textAlign: 'right', width: 80 }}>Qty</th>
                <th style={{ width: 70 }}>Unit</th>
                <th style={{ textAlign: 'right', width: 120 }}>Unit Price</th>
                <th style={{ textAlign: 'right', width: 120 }}>Line Total</th>
                <th style={{ width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {lineItems.map((li, rowIndex) => {
                const row = rowValues[li.id] ?? lineItemToRow(li);
                const isSaving = savingIds.has(li.id);
                const rowErr = rowErrors[li.id];
                return (
                  <>
                    <tr
                      key={li.id}
                      style={{ opacity: isSaving ? 0.6 : 1 }}
                    >
                      <td>
                        <input
                          ref={setInputRef(rowIndex, 0)}
                          type="text"
                          value={row.description}
                          onChange={e => setRowField(li.id, 'description', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, rowIndex, 0, li.id)}
                          onBlur={() => handleRowBlur(rowIndex, li.id)}
                          disabled={isSaving || !canEdit}
                          placeholder="Description"
                        />
                      </td>
                      <td>
                        <input
                          ref={setInputRef(rowIndex, 1)}
                          type="number"
                          min="0"
                          step="any"
                          value={row.quantity}
                          onChange={e => setRowField(li.id, 'quantity', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, rowIndex, 1, li.id)}
                          onBlur={() => handleRowBlur(rowIndex, li.id)}
                          disabled={isSaving || !canEdit}
                          style={{ textAlign: 'right', width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          ref={setInputRef(rowIndex, 2)}
                          type="text"
                          value={row.unit}
                          onChange={e => setRowField(li.id, 'unit', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, rowIndex, 2, li.id)}
                          onBlur={() => handleRowBlur(rowIndex, li.id)}
                          disabled={isSaving || !canEdit}
                          placeholder="ea"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          ref={setInputRef(rowIndex, 3)}
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.unitPrice}
                          onChange={e => setRowField(li.id, 'unitPrice', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, rowIndex, 3, li.id)}
                          onBlur={() => handleRowBlur(rowIndex, li.id)}
                          disabled={isSaving || !canEdit}
                          style={{ textAlign: 'right', width: '100%' }}
                        />
                      </td>
                      <td className="currency">
                        {formatCurrency((parseFloat(row.quantity) || 0) * (parseFloat(row.unitPrice) || 0))}
                      </td>
                      <td>
                        {canEdit && (
                          <button
                            className="btn btn-ghost btn-sm"
                            style={{ color: '#ef4444' }}
                            onClick={() => { void handleDeleteLine(li.id); }}
                            disabled={isSaving}
                            title="Delete line"
                          >
                            <TrashIcon />
                          </button>
                        )}
                      </td>
                    </tr>
                    {rowErr && (
                      <tr key={`${li.id}-err`}>
                        <td colSpan={6} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
                          {rowErr}
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}

              {/* Always-present blank new row */}
              {canEdit && (() => {
                const newRowIndex = lineItems.length;
                const isNewSaving = savingIds.has('new');
                const newRowErr = rowErrors['new'];
                return (
                  <>
                    <tr style={{ opacity: isNewSaving ? 0.6 : 1 }}>
                      <td>
                        <input
                          ref={el => {
                            newRowDescRef.current = el;
                            setInputRef(newRowIndex, 0)(el);
                          }}
                          type="text"
                          value={newRow.description}
                          onChange={e => setNewRowField('description', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, newRowIndex, 0, 'new')}
                          onBlur={() => handleNewRowBlur(newRowIndex)}
                          disabled={isNewSaving}
                          placeholder="Description"
                        />
                      </td>
                      <td>
                        <input
                          ref={setInputRef(newRowIndex, 1)}
                          type="number"
                          min="0"
                          step="any"
                          value={newRow.quantity}
                          onChange={e => setNewRowField('quantity', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, newRowIndex, 1, 'new')}
                          onBlur={() => handleNewRowBlur(newRowIndex)}
                          disabled={isNewSaving}
                          style={{ textAlign: 'right', width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          ref={setInputRef(newRowIndex, 2)}
                          type="text"
                          value={newRow.unit}
                          onChange={e => setNewRowField('unit', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, newRowIndex, 2, 'new')}
                          onBlur={() => handleNewRowBlur(newRowIndex)}
                          disabled={isNewSaving}
                          placeholder="ea"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          ref={setInputRef(newRowIndex, 3)}
                          type="number"
                          min="0"
                          step="0.01"
                          value={newRow.unitPrice}
                          onChange={e => setNewRowField('unitPrice', e.target.value)}
                          onKeyDown={e => handleCellKeyDown(e, newRowIndex, 3, 'new')}
                          onBlur={() => handleNewRowBlur(newRowIndex)}
                          disabled={isNewSaving}
                          style={{ textAlign: 'right', width: '100%' }}
                        />
                      </td>
                      <td className="currency">
                        {newRow.description
                          ? formatCurrency((parseFloat(newRow.quantity) || 0) * (parseFloat(newRow.unitPrice) || 0))
                          : ''}
                      </td>
                      <td></td>
                    </tr>
                    {newRowErr && (
                      <tr>
                        <td colSpan={6} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
                          {newRowErr}
                        </td>
                      </tr>
                    )}
                  </>
                );
              })()}
            </tbody>
            {lineItems.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4} style={{ textAlign: 'right', fontWeight: 600, color: '#64748b', fontSize: 13 }}>
                    Total
                  </td>
                  <td className="currency" style={{ fontWeight: 700, color: '#0f172a' }}>
                    {formatCurrency(total)}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Received Qty — separate section */}
        {lineItems.length > 0 && canEdit && (
          <div className="table-container" style={{ marginTop: 24 }}>
            <div className="table-toolbar" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600, fontSize: 14, color: '#0f172a' }}>Deliveries / Receipt</span>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => { void handleSaveReceipt(); }}
                disabled={savingReceipt}
              >
                {savingReceipt ? 'Saving…' : 'Save Receipt'}
              </button>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th style={{ textAlign: 'right' }}>Ordered Qty</th>
                  <th style={{ textAlign: 'right', width: 140 }}>Received Qty</th>
                </tr>
              </thead>
              <tbody>
                {lineItems.map(li => (
                  <tr key={li.id}>
                    <td>{li.description}</td>
                    <td style={{ textAlign: 'right', color: '#64748b' }}>{li.quantity}</td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={receivedQtys[li.id] ?? '0'}
                        onChange={e =>
                          setReceivedQtys(prev => ({ ...prev, [li.id]: e.target.value }))
                        }
                        style={{ textAlign: 'right', width: 100 }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit PO modal */}
      {showEditModal && po && (
        <Modal title="Edit Purchase Order" onClose={() => { setShowEditModal(false); setEditError(null); }}>
          {editError && <div className="error-msg" style={{ marginBottom: 16 }}>{editError}</div>}
          <POForm
            jobId={jobId}
            initialValues={po}
            onSubmit={handleEditPO}
            onCancel={() => { setShowEditModal(false); setEditError(null); }}
            isLoading={editSaving}
          />
        </Modal>
      )}
    </>
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
cd "/Users/cameronoflaherty/Desktop/Claude Code/Projects/SBP-JMS"
pnpm typecheck
```

Expected: no errors. If there are errors, fix them before committing.

- [ ] **Step 3: Run all tests**

```bash
pnpm test
```

Expected: all tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/purchase-orders/components/PODetailPage.tsx \
        src/purchase-orders/hooks/useLineItemHistory.ts \
        src/purchase-orders/hooks/useEditableRows.ts
git commit -m "feat: Xero-style always-editable line items table with undo/redo"
```

---

## Self-Review Checklist

- [x] **Spec coverage**
  - Always-blank bottom row → blank `newRow` always rendered when `canEdit`
  - Enter commits immediately → `handleSaveNewRow` / `handleSaveRow` hit `lineItemsApi` directly
  - Tab moves fields → `handleCellKeyDown` with `colIndex === COLS - 1` guard
  - Blur save → `handleRowBlur` / `handleNewRowBlur` with `setTimeout(0)` focus check
  - Escape reverts → `revertRow` / `resetNewRow`
  - Undo Cmd+Z → keydown listener → `handleUndoRef.current()`
  - Redo Cmd+Y → keydown listener → `handleRedoRef.current()`
  - Undo/redo errors → `historyError` banner
  - Per-row save errors → `rowErrors` inline below row
  - Received Qty separate → own card below line items table
  - No Rust changes → confirmed, all IPC commands already exist

- [x] **No placeholders** — all code written in full

- [x] **Type consistency** — `EditableRow` defined in `useEditableRows.ts`, imported in `useLineItemHistory.ts` and `PODetailPage.tsx`. `LineItemOp` defined in `useLineItemHistory.ts`. `lineItemToRow` and `isDirtyRow` exported from `useEditableRows.ts` and used in tests.
