import { useReducer } from 'react';
import type { LineItem } from '@/types';

// Defined here to avoid circular dependency; re-exported from useEditableRows in Task 2
export interface EditableRow {
  description: string;
  quantity: string;
  unitPrice: string;
  unit: string;
}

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
