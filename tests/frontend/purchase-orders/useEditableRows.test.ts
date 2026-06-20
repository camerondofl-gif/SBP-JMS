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

describe('EMPTY_ROW', () => {
  it('should have expected default values', () => {
    expect(EMPTY_ROW).toEqual({
      description: '',
      quantity: '1',
      unitPrice: '0.00',
      unit: '',
    });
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
