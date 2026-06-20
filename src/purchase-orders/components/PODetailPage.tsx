import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { jobsApi } from '@/jobs/api';
import { usePurchaseOrderDetail } from '../hooks/usePurchaseOrders';
import { purchaseOrdersApi, lineItemsApi } from '../api';
import { useSuppliers } from '@/suppliers/hooks/useSuppliers';
import { useEditableRows, lineItemToRow } from '../hooks/useEditableRows';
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
  const { po, lineItems, loading, error, refetch } =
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
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const setRowError = (id: number | 'new', msg: string) =>
    setRowErrors(prev => ({ ...prev, [String(id)]: msg }));
  const clearRowError = (id: number | 'new') =>
    setRowErrors(prev => { const n = { ...prev }; delete n[String(id)]; return n; });

  // Stable ref wrappers for functions that change identity but are semantically stable
  const markSavingRef = useRef(markSaving);
  markSavingRef.current = markSaving;
  const unmarkSavingRef = useRef(unmarkSaving);
  unmarkSavingRef.current = unmarkSaving;
  const clearRowErrorRef = useRef(clearRowError);
  clearRowErrorRef.current = clearRowError;
  const pushRef = useRef(push);
  pushRef.current = push;
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const resetNewRowRef = useRef(resetNewRow);
  resetNewRowRef.current = resetNewRow;

  // Undo / redo state
  const [historyProcessing, setHistoryProcessing] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Received qtys (separate section, unchanged)
  const [receivedQtys, setReceivedQtys] = useState<Record<number, string>>({});
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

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
    clearRowErrorRef.current(id);
    markSavingRef.current(id);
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
      pushRef.current({ type: 'edit', id, before, after: row });
      await refetchRef.current();
    } catch (e) {
      setRowError(id, String(e));
    } finally {
      unmarkSavingRef.current(id);
    }
  }, [lineItems, rowValues, isDirty]);

  // --- Save new row ---
  const handleSaveNewRow = useCallback(async () => {
    if (!newRow.description.trim()) return;
    clearRowErrorRef.current('new');
    markSavingRef.current('new');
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
      pushRef.current({ type: 'add', lineItem: created });
      resetNewRowRef.current();
      await refetchRef.current();
      // After refetch, focus blank row description
      requestAnimationFrame(() => newRowDescRef.current?.focus());
    } catch (e) {
      setRowError('new', String(e));
    } finally {
      unmarkSavingRef.current('new');
    }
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
    setReceiptError(null);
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
    } catch (e) {
      setReceiptError(String(e));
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
                const rowErr = rowErrors[String(li.id)];
                return (
                  <React.Fragment key={li.id}>
                    <tr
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
                      <tr>
                        <td colSpan={6} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
                          {rowErr}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}

              {/* Always-present blank new row */}
              {canEdit && (() => {
                const newRowIndex = lineItems.length;
                const isNewSaving = savingIds.has('new');
                const newRowErr = rowErrors['new'];
                return (
                  <React.Fragment>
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
                  </React.Fragment>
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
              {receiptError && (
                <span style={{ fontSize: 12, color: '#ef4444' }}>{receiptError}</span>
              )}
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
