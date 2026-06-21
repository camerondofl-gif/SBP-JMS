import { useState, useEffect } from 'react';
import type { LineItem } from '@/types';

export interface EditableRow {
  description: string;
  quantity: string;
  unitPrice: string;
  unit: string;
  costCodeId: string;
}

export const EMPTY_ROW: EditableRow = {
  description: '',
  quantity: '1',
  unitPrice: '0.00',
  unit: '',
  costCodeId: '',
};

export function lineItemToRow(li: LineItem): EditableRow {
  return {
    description: li.description,
    quantity: String(li.quantity),
    unitPrice: String(li.unitPrice),
    unit: li.unit ?? '',
    costCodeId: li.costCodeId != null ? String(li.costCodeId) : '',
  };
}

export function isDirtyRow(row: EditableRow, li: LineItem): boolean {
  const rowCostCodeId = row.costCodeId ? parseInt(row.costCodeId) : null;
  return (
    row.description !== li.description ||
    parseFloat(row.quantity) !== li.quantity ||
    parseFloat(row.unitPrice) !== li.unitPrice ||
    (row.unit || null) !== li.unit ||
    rowCostCodeId !== li.costCodeId
  );
}

export function useEditableRows(lineItems: LineItem[]) {
  const [rowValues, setRowValues] = useState<Record<number, EditableRow>>({});
  const [newRow, setNewRow] = useState<EditableRow>(EMPTY_ROW);
  const [savingIds, setSavingIds] = useState<Set<number | 'new'>>(new Set());

  // Derive a stable string key from lineItems *content* so the effect only fires
  // when items actually change — not just when the caller passes a new array ref.
  // String primitives compare by value, so React's dep check is reference-free.
  const lineItemsKey = lineItems
    .map(li => `${li.id}:${li.description}:${li.quantity}:${li.unitPrice}:${li.unit ?? ''}:${li.costCodeId ?? ''}`)
    .join('|');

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
    // lineItemsKey (not lineItems) is the dep — avoids infinite loops on unstable refs.
    // savingIds deliberately omitted — rows in-flight keep their in-progress values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineItemsKey]);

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
