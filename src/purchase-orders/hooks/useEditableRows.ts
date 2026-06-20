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
  // Rows currently in savingIds keep their in-progress values to avoid
  // overwriting an edit that is mid-flight.
  useEffect(() => {
    setRowValues(prev => {
      const next: Record<number, EditableRow> = {};
      let changed = Object.keys(prev).length !== lineItems.length;

      for (const li of lineItems) {
        const newRow = savingIds.has(li.id)
          ? (prev[li.id] ?? lineItemToRow(li))
          : lineItemToRow(li);
        next[li.id] = newRow;

        if (!changed) {
          const existing = prev[li.id];
          if (
            !existing ||
            existing.description !== newRow.description ||
            existing.quantity !== newRow.quantity ||
            existing.unitPrice !== newRow.unitPrice ||
            existing.unit !== newRow.unit
          ) {
            changed = true;
          }
        }
      }

      // Return prev unchanged if content is the same — React bails out, prevents
      // infinite loop when lineItems is a new array reference with identical content
      return changed ? next : prev;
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
