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
