import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { jobsApi } from '@/jobs/api';
import { usePurchaseOrderDetail } from '../hooks/usePurchaseOrders';
import { purchaseOrdersApi, lineItemsApi, receiptsApi } from '../api';
import { useSuppliers } from '@/suppliers/hooks/useSuppliers';
import { useEditableRows, lineItemToRow } from '../hooks/useEditableRows';
import { useLineItemHistory } from '../hooks/useLineItemHistory';
import { usePOExport } from '../hooks/usePOExport';
import { usePOSend } from '../hooks/usePOSend';
import { useRecentlyVisited } from '@/dashboard/hooks/useRecentlyVisited';
import { JobContextBanner } from '@/shared/components/JobContextBanner';
import { StatusBadge } from '@/shared/components/StatusBadge';
import { StatusPillDropdown } from '@/shared/components/StatusPillDropdown';
import { formatCurrency } from '@/shared/components/CurrencyCell';
import { Modal } from '@/shared/components/Modal';
import { POForm } from './POForm';
import { costCodesApi } from '@/budgets/api';
import type { Job, NewPurchaseOrder, CostCode, POStatus, Receipt } from '@/types';

const COLS = 4; // description, qty, unit, unitPrice (cost code select has native tab behaviour)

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

function SendIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}

function formatPriceInput(value: string): string {
  const n = parseFloat(value);
  if (isNaN(n)) return value;
  return new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

function autoResize(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
  const row = el.closest('tr');
  if (row) {
    const h = `${el.scrollHeight}px`;
    const inputs = row.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select');
    inputs.forEach(input => { input.style.height = h; });
  }
}

export function PODetailPage() {
  const { id, poId } = useParams<{ id: string; poId: string }>();
  const jobId = parseInt(id!, 10);
  const poIdNum = parseInt(poId!, 10);

  const [job, setJob] = useState<Job | null>(null);
  const [costCodes, setCostCodes] = useState<CostCode[]>([]);
  const { po, lineItems, loading, error, refetch } =
    usePurchaseOrderDetail(poIdNum);
  const { suppliers } = useSuppliers();
  const { recordVisit } = useRecentlyVisited();

  // PDF export
  const { exportPO, exporting, exportResult, exportError, clearExport } = usePOExport();
  const { sendPO, sending, sendError, clearSendError } = usePOSend();

  const handleSendPO = async () => {
    if (!po) return;
    const ok = await sendPO(po);
    if (ok) await refetch();
  };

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
  const [invoiceRef, setInvoiceRef] = useState<string>('');
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  // Previous claims (receipts ledger)
  const [claimRecords, setClaimRecords] = useState<Receipt[]>([]);
  const [editingClaimId, setEditingClaimId] = useState<number | null>(null);
  const [editingClaimValues, setEditingClaimValues] = useState({ invoiceReference: '', date: '', totalExTax: '' });
  const [savingClaim, setSavingClaim] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [confirmDeleteClaimId, setConfirmDeleteClaimId] = useState<number | null>(null);

  // PO header edit modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Tracks which row's unit price input is focused (to show raw vs. formatted value)
  const [focusedUnitPrice, setFocusedUnitPrice] = useState<number | 'new' | null>(null);

  // Cancel confirmation
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // 2D ref array: inputRefs[rowIndex][colIndex]
  // rowIndex 0..n-1 = saved items, rowIndex n = blank new row
  const inputRefs = useRef<(HTMLInputElement | HTMLTextAreaElement | null)[][]>([]);
  const newRowDescRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  // One select ref per row (cost code column) — used so blur handler knows focus is still in the row
  const selectRefs = useRef<(HTMLSelectElement | null)[]>([]);
  const newRowSelectRef = useRef<HTMLSelectElement | null>(null);
  const lineItemsTableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    jobsApi.get(jobId).then(setJob).catch(() => {});
    costCodesApi.listByJob(jobId).then(setCostCodes).catch(() => {});
  }, [jobId]);

  useEffect(() => {
    if (po) {
      const supplierName = po.supplierId
        ? suppliers.find(s => s.id === po.supplierId)?.name
        : undefined;
      const label = supplierName
        ? `${po.poNumber} - ${supplierName}`
        : po.poNumber;
      recordVisit({
        type: 'po',
        id: String(po.id),
        label,
        path: `/jobs/${jobId}/purchase-orders/${po.id}`,
      });
    }
  }, [po, jobId, recordVisit]);

  useEffect(() => {
    const map: Record<number, string> = {};
    lineItems.forEach(li => { map[li.id] = String(li.receivedQuantity); });
    setReceivedQtys(map);
  }, [lineItems]);

  useEffect(() => {
    setInvoiceRef(po?.supplierInvoiceRef ?? '');
  }, [po?.supplierInvoiceRef]);

  useEffect(() => {
    receiptsApi.listByPO(poIdNum).then(setClaimRecords).catch(() => {});
  }, [poIdNum]);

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
        costCodeId: row.costCodeId ? parseInt(row.costCodeId) : null,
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
        costCodeId: newRow.costCodeId ? parseInt(newRow.costCodeId) : null,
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

  useEffect(() => {
    if (!lineItemsTableRef.current) return;
    requestAnimationFrame(() => {
      lineItemsTableRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea').forEach(autoResize);
    });
  }, [lineItems]);

  // --- Per-cell keyboard handler ---
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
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
      const rowSelect = selectRefs.current[rowIndex];
      const stillInRow = rowInputs.some(input => input === focused) || focused === rowSelect;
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
      const isNewRowSelect = focused === newRowSelectRef.current;
      const stillInRow = rowInputs.some(input => input === focused) || isNewRowDesc || isNewRowSelect;
      if (!stillInRow && newRow.description.trim()) {
        void handleSaveNewRow();
      }
    }, 0);
  };

  // --- Claim records (receipts ledger) ---
  const refreshClaims = () =>
    receiptsApi.listByPO(poIdNum).then(setClaimRecords).catch(() => {});

  // --- Received qty handlers (separate section) ---
  const handleSaveReceipt = async () => {
    if (!po) return;
    setSavingReceipt(true);
    setReceiptError(null);
    try {
      // Per-line deltas: how much more (or less) is being claimed in this receipt event.
      // The backend records these in receipt_line_items and increments each line item's
      // received_quantity, so deleting the receipt later reverses the quantities cleanly.
      const lines = lineItems
        .map(li => ({
          lineItemId: li.id,
          quantity: (parseFloat(receivedQtys[li.id] ?? '0') || 0) - li.receivedQuantity,
        }))
        .filter(l => l.quantity !== 0);

      // Persist the supplier invoice ref on the PO regardless.
      await purchaseOrdersApi.update(po.id, {
        jobId: po.jobId,
        supplierId: po.supplierId,
        status: po.status,
        issuedDate: po.issuedDate,
        notes: po.notes,
        supplierInvoiceRef: invoiceRef.trim() || null,
      });

      if (lines.length === 0) {
        setReceiptError('No new quantities to claim — adjust Received Qty before saving.');
        return;
      }

      await receiptsApi.create({
        purchaseOrderId: po.id,
        invoiceReference: invoiceRef.trim() || null,
        date: new Date().toISOString().slice(0, 10),
        lines,
      });
      await Promise.all([refetch(), refreshClaims()]);
    } catch (e) {
      setReceiptError(String(e));
    } finally {
      setSavingReceipt(false);
    }
  };

  const startEditClaim = (r: Receipt) => {
    setEditingClaimValues({
      invoiceReference: r.invoiceReference ?? '',
      date: r.date,
      totalExTax: String(r.totalExTax),
    });
    setEditingClaimId(r.id);
    setClaimError(null);
  };

  const cancelEditClaim = () => {
    setEditingClaimId(null);
    setClaimError(null);
  };

  const handleSaveClaim = async () => {
    if (!po || editingClaimId === null) return;
    setSavingClaim(true);
    setClaimError(null);
    try {
      await receiptsApi.update(
        editingClaimId,
        editingClaimValues.invoiceReference.trim() || null,
        editingClaimValues.date,
      );
      await refreshClaims();
      setEditingClaimId(null);
    } catch (e) {
      setClaimError(String(e));
    } finally {
      setSavingClaim(false);
    }
  };

  const handleDeleteClaim = async (id: number) => {
    try {
      await receiptsApi.delete(id);
      setConfirmDeleteClaimId(null);
      // refetch reloads line items (received_quantity reversed by the backend), so the
      // receipt table's per-row + footer "Previous Claim" figures reconcile.
      await Promise.all([refetch(), refreshClaims()]);
    } catch (e) {
      setClaimError(String(e));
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
        supplierId: po.supplierId,
        status: 'cancelled',
        issuedDate: po.issuedDate,
        notes: po.notes,
        supplierInvoiceRef: po.supplierInvoiceRef,
      });
      setConfirmCancel(false);
      await refetch();
    } catch (e) {
      setCancelError(String(e));
    } finally {
      setCancelling(false);
    }
  };

  // --- Status change ---
  const [statusChanging, setStatusChanging] = useState(false);

  const handleStatusChange = async (newStatus: POStatus) => {
    if (!po) return;
    setStatusChanging(true);
    try {
      await purchaseOrdersApi.update(po.id, {
        jobId: po.jobId,
        supplierId: po.supplierId,
        status: newStatus,
        issuedDate: po.issuedDate,
        notes: po.notes,
        supplierInvoiceRef: po.supplierInvoiceRef,
      });
      await refetch();
    } catch {
      // status pill will just not change — no dedicated error UI needed here
    } finally {
      setStatusChanging(false);
    }
  };

  const statusOptions: POStatus[] = (['draft', 'issued', 'partially_received', 'received'] as POStatus[])
    .filter(s => s !== po?.status);

  if (loading) return <div className="loading">Loading purchase order…</div>;
  if (error) return <div className="error-msg" style={{ margin: 24 }}>{error}</div>;
  if (!po) return <div className="error-msg" style={{ margin: 24 }}>Purchase order not found.</div>;

  const total = lineItems.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0);
  const canEdit = po.status !== 'cancelled';

  // Build ref setter for a given [rowIndex][colIndex]
  const setInputRef = (rowIndex: number, colIndex: number) =>
    (el: HTMLInputElement | HTMLTextAreaElement | null) => {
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
            <button
              className="btn btn-success"
              onClick={() => { void handleSendPO(); }}
              disabled={sending}
            >
              <SendIcon /> {sending ? 'Sending…' : po.status === 'draft' ? 'Send Purchase Order' : 'Resend Purchase Order'}
            </button>
          )}
          <button
            className="btn btn-secondary"
            onClick={() => { void exportPO(poIdNum); }}
            disabled={exporting}
          >
            {exporting ? 'Exporting…' : 'Export PDF'}
          </button>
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

      {exportResult && (
        <div
          style={{
            margin: '0 32px',
            padding: '8px 12px',
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 6,
            fontSize: 13,
            color: '#15803d',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>Saved to {exportResult.path}</span>
          <button
            onClick={clearExport}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#15803d', fontSize: 16, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
      )}
      {exportError && (
        <div
          style={{
            margin: '0 32px',
            padding: '8px 12px',
            background: '#fefce8',
            border: '1px solid #fde68a',
            borderRadius: 6,
            fontSize: 13,
            color: '#92400e',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{exportError}</span>
          <button
            onClick={clearExport}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#92400e', fontSize: 16, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
      )}

      {sendError && (
        <div
          style={{
            margin: '0 32px',
            padding: '8px 12px',
            background: '#fefce8',
            border: '1px solid #fde68a',
            borderRadius: 6,
            fontSize: 13,
            color: '#92400e',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{sendError}</span>
          <button
            onClick={clearSendError}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#92400e', fontSize: 16, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
      )}

      {cancelError && <div className="error-msg" style={{ margin: '0 32px' }}>{cancelError}</div>}

      <div className="page-body">
        {/* PO Header Card */}
        <div className="po-header-card">
          <div className="po-header-grid">
            <div className="po-header-field">
              <label>Status</label>
              <p>
                {canEdit
                  ? <StatusPillDropdown status={po.status} options={statusOptions} onChange={handleStatusChange} disabled={statusChanging} />
                  : <StatusBadge status={po.status} />}
              </p>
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
          <table ref={lineItemsTableRef} className="line-items-table">
            <thead>
              <tr>
                <th>Description</th>
                <th style={{ width: 160 }}>Cost Code</th>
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
                        <textarea
                          ref={setInputRef(rowIndex, 0)}
                          rows={1}
                          value={row.description}
                          onChange={e => { setRowField(li.id, 'description', e.target.value); setTimeout(() => autoResize(e.target), 0); }}
                          onKeyDown={e => handleCellKeyDown(e, rowIndex, 0, li.id)}
                          onBlur={() => handleRowBlur(rowIndex, li.id)}
                          disabled={isSaving || !canEdit}
                          placeholder="Description"
                        />
                      </td>
                      <td>
                        <select
                          ref={el => { selectRefs.current[rowIndex] = el; }}
                          value={row.costCodeId}
                          onChange={e => setRowField(li.id, 'costCodeId', e.target.value)}
                          onBlur={() => handleRowBlur(rowIndex, li.id)}
                          disabled={isSaving || !canEdit}
                          style={{ width: '100%' }}
                        >
                          <option value="">— none —</option>
                          {costCodes.map(cc => (
                            <option key={cc.id} value={String(cc.id)}>{cc.code} — {cc.name}</option>
                          ))}
                        </select>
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
                          type="text"
                          inputMode="decimal"
                          value={focusedUnitPrice === li.id ? row.unitPrice : formatPriceInput(row.unitPrice)}
                          onFocus={() => setFocusedUnitPrice(li.id)}
                          onChange={e => setRowField(li.id, 'unitPrice', e.target.value.replace(/[^0-9.]/g, ''))}
                          onKeyDown={e => handleCellKeyDown(e, rowIndex, 3, li.id)}
                          onBlur={() => { setFocusedUnitPrice(null); handleRowBlur(rowIndex, li.id); }}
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
                        <td colSpan={7} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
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
                  <React.Fragment key="new-row">
                    <tr style={{ opacity: isNewSaving ? 0.6 : 1 }}>
                      <td>
                        <textarea
                          ref={el => {
                            newRowDescRef.current = el;
                            setInputRef(newRowIndex, 0)(el);
                          }}
                          rows={1}
                          value={newRow.description}
                          onChange={e => { setNewRowField('description', e.target.value); setTimeout(() => autoResize(e.target), 0); }}
                          onKeyDown={e => handleCellKeyDown(e, newRowIndex, 0, 'new')}
                          onBlur={() => handleNewRowBlur(newRowIndex)}
                          disabled={isNewSaving}
                          placeholder="Description"
                        />
                      </td>
                      <td>
                        <select
                          ref={el => { newRowSelectRef.current = el; }}
                          value={newRow.costCodeId}
                          onChange={e => setNewRowField('costCodeId', e.target.value)}
                          onBlur={() => handleNewRowBlur(newRowIndex)}
                          disabled={isNewSaving}
                          style={{ width: '100%' }}
                        >
                          <option value="">— none —</option>
                          {costCodes.map(cc => (
                            <option key={cc.id} value={String(cc.id)}>{cc.code} — {cc.name}</option>
                          ))}
                        </select>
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
                          type="text"
                          inputMode="decimal"
                          value={focusedUnitPrice === 'new' ? newRow.unitPrice : formatPriceInput(newRow.unitPrice)}
                          onFocus={() => setFocusedUnitPrice('new')}
                          onChange={e => setNewRowField('unitPrice', e.target.value.replace(/[^0-9.]/g, ''))}
                          onKeyDown={e => handleCellKeyDown(e, newRowIndex, 3, 'new')}
                          onBlur={() => { setFocusedUnitPrice(null); handleNewRowBlur(newRowIndex); }}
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
                        <td colSpan={7} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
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
                <tr style={{ borderTop: '2px solid var(--border)' }}>
                  <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600, color: '#64748b', fontSize: 13, paddingTop: 16, paddingBottom: 16 }}>
                    Total
                  </td>
                  <td className="currency" style={{ fontWeight: 700, color: '#0f172a', paddingTop: 16, paddingBottom: 16 }}>
                    {formatCurrency(total)}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Deliveries / Receipt section */}
        {lineItems.length > 0 && canEdit && (() => {
          const totLineItemTotal = lineItems.reduce((s, li) => s + li.quantity * li.unitPrice, 0);
          const totClaimedTotal = lineItems.reduce((s, li) => s + (parseFloat(receivedQtys[li.id] ?? '0') || 0) * li.unitPrice, 0);
          // Previous Claim is each line's already-received amount. Kept in sync with the
          // receipts ledger by the backend (incremented on save, reversed on delete), so
          // per-row and footer figures always reconcile with the Previous Claims table.
          const totPreviousClaim = lineItems.reduce((s, li) => s + li.receivedQuantity * li.unitPrice, 0);
          const totThisClaim = totClaimedTotal - totPreviousClaim;
          return (
            <div className="table-container" style={{ marginTop: 24 }}>
              <div className="table-toolbar" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 14, color: '#0f172a' }}>Deliveries / Receipt</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>Supplier Invoice Ref</span>
                    <input
                      type="text"
                      placeholder="e.g. INV-2024-001"
                      value={invoiceRef}
                      onChange={e => setInvoiceRef(e.target.value)}
                      style={{ width: 180 }}
                    />
                  </label>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => { void handleSaveReceipt(); }}
                    disabled={savingReceipt}
                  >
                    {savingReceipt ? 'Saving…' : 'Save Receipt'}
                  </button>
                </div>
                {receiptError && (
                  <span style={{ fontSize: 12, color: '#ef4444', width: '100%' }}>{receiptError}</span>
                )}
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th style={{ textAlign: 'right' }}>Line Item Total</th>
                    <th style={{ textAlign: 'right', width: 130 }}>Received Qty</th>
                    <th style={{ textAlign: 'right' }}>Claimed Total</th>
                    <th style={{ textAlign: 'right' }}>Previous Claim</th>
                    <th style={{ textAlign: 'right' }}>Total This Claim</th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map(li => {
                    const lineItemTotal = li.quantity * li.unitPrice;
                    const receivedQty = parseFloat(receivedQtys[li.id] ?? '0') || 0;
                    const claimedTotal = receivedQty * li.unitPrice;
                    const previousClaim = li.receivedQuantity * li.unitPrice;
                    const thisClaimTotal = claimedTotal - previousClaim;
                    return (
                      <tr key={li.id}>
                        <td>{li.description}</td>
                        <td className="currency" style={{ color: '#64748b' }}>{formatCurrency(lineItemTotal)}</td>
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
                        <td className="currency">{formatCurrency(claimedTotal)}</td>
                        <td className="currency" style={{ color: '#64748b' }}>{formatCurrency(previousClaim)}</td>
                        <td className="currency" style={{ fontWeight: 600, color: thisClaimTotal < 0 ? '#ef4444' : '#0f172a' }}>{formatCurrency(thisClaimTotal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop: '2px solid var(--border)' }}>
                    <td style={{ textAlign: 'right', fontWeight: 600, color: '#64748b', fontSize: 13, paddingTop: 12, paddingBottom: 12 }}>
                      Total
                    </td>
                    <td className="currency" style={{ fontWeight: 700, color: '#0f172a', paddingTop: 12, paddingBottom: 12 }}>
                      {formatCurrency(totLineItemTotal)}
                    </td>
                    <td></td>
                    <td className="currency" style={{ fontWeight: 700, color: '#0f172a', paddingTop: 12, paddingBottom: 12 }}>
                      {formatCurrency(totClaimedTotal)}
                    </td>
                    <td className="currency" style={{ fontWeight: 700, color: '#64748b', paddingTop: 12, paddingBottom: 12 }}>
                      {formatCurrency(totPreviousClaim)}
                    </td>
                    <td className="currency" style={{ fontWeight: 700, paddingTop: 12, paddingBottom: 12, color: totThisClaim < 0 ? '#ef4444' : '#0f172a' }}>
                      {formatCurrency(totThisClaim)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        })()}

        {/* Previous Claims ledger */}
        {po && (() => {
          const claimTotal = claimRecords.reduce((s, r) => s + r.totalExTax, 0);
          return (
            <div className="table-container" style={{ marginTop: 24 }}>
              <div className="table-toolbar">
                <span style={{ fontWeight: 600, fontSize: 14, color: '#0f172a' }}>Previous Claims</span>
              </div>
              {claimError && (
                <div style={{ padding: '6px 16px', fontSize: 12, color: '#ef4444' }}>{claimError}</div>
              )}
              <table>
                <thead>
                  <tr>
                    <th>Invoice Reference</th>
                    <th style={{ textAlign: 'right' }}>Date</th>
                    <th style={{ textAlign: 'right' }}>Total Ex Tax</th>
                    {canEdit && <th style={{ width: 100 }}></th>}
                  </tr>
                </thead>
                <tbody>
                  {claimRecords.map(r => (
                    editingClaimId === r.id ? (
                      <tr key={r.id}>
                        <td>
                          <input
                            type="text"
                            value={editingClaimValues.invoiceReference}
                            onChange={e => setEditingClaimValues(v => ({ ...v, invoiceReference: e.target.value }))}
                            placeholder="e.g. INV-2024-001"
                            style={{ width: '100%' }}
                          />
                        </td>
                        <td>
                          <input
                            type="date"
                            value={editingClaimValues.date}
                            onChange={e => setEditingClaimValues(v => ({ ...v, date: e.target.value }))}
                            style={{ width: '100%' }}
                          />
                        </td>
                        <td className="currency" style={{ color: '#64748b' }} title="Derived from claimed quantities — edit via the receipt table above">
                          {formatCurrency(r.totalExTax)}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => { void handleSaveClaim(); }}
                            disabled={savingClaim}
                            style={{ marginRight: 4 }}
                          >
                            {savingClaim ? '…' : 'Save'}
                          </button>
                          <button className="btn btn-secondary btn-sm" onClick={cancelEditClaim}>
                            Cancel
                          </button>
                        </td>
                      </tr>
                    ) : confirmDeleteClaimId === r.id ? (
                      <tr key={r.id} style={{ background: '#fef2f2' }}>
                        <td colSpan={canEdit ? 4 : 3} style={{ fontSize: 13, color: '#dc2626' }}>
                          Delete this claim?{' '}
                          <button
                            className="btn btn-sm"
                            style={{ background: '#dc2626', color: '#fff', marginRight: 4 }}
                            onClick={() => { void handleDeleteClaim(r.id); }}
                          >
                            Yes, delete
                          </button>
                          <button className="btn btn-secondary btn-sm" onClick={() => setConfirmDeleteClaimId(null)}>
                            Cancel
                          </button>
                        </td>
                      </tr>
                    ) : (
                      <tr key={r.id}>
                        <td>{r.invoiceReference ?? <span style={{ color: '#94a3b8' }}>—</span>}</td>
                        <td style={{ textAlign: 'right', color: '#64748b' }}>{r.date}</td>
                        <td className="currency">{formatCurrency(r.totalExTax)}</td>
                        {canEdit && (
                          <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => startEditClaim(r)}
                              style={{ marginRight: 4 }}
                              disabled={editingClaimId !== null}
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-sm"
                              style={{ color: '#ef4444', background: 'none', border: '1px solid #fca5a5' }}
                              onClick={() => setConfirmDeleteClaimId(r.id)}
                              disabled={editingClaimId !== null}
                            >
                              Delete
                            </button>
                          </td>
                        )}
                      </tr>
                    )
                  ))}
                  {claimRecords.length === 0 && editingClaimId === null && (
                    <tr>
                      <td colSpan={canEdit ? 4 : 3} style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', padding: '16px 0' }}>
                        No claims recorded yet
                      </td>
                    </tr>
                  )}
                </tbody>
                {claimRecords.length > 0 && (
                  <tfoot>
                    <tr style={{ borderTop: '2px solid var(--border)' }}>
                      <td colSpan={2} style={{ textAlign: 'right', fontWeight: 600, color: '#64748b', fontSize: 13, paddingTop: 12, paddingBottom: 12 }}>
                        Total
                      </td>
                      <td className="currency" style={{ fontWeight: 700, color: '#0f172a', paddingTop: 12, paddingBottom: 12 }}>
                        {formatCurrency(claimTotal)}
                      </td>
                      {canEdit && <td></td>}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          );
        })()}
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
