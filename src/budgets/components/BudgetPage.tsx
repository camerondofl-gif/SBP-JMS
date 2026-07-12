import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { jobsApi } from '@/jobs/api';
import { useBudget } from '../hooks/useBudget';
import { useBudgetExport } from '../hooks/useBudgetExport';
import { JobContextBanner } from '@/shared/components/JobContextBanner';
import { formatCurrency } from '@/shared/components/CurrencyCell';
import { purchaseOrdersApi } from '@/purchase-orders/api';
import { suppliersApi } from '@/suppliers/api';
import type { Job, PurchaseOrder, Supplier } from '@/types';

function formatPriceInput(value: string): string {
  const n = parseFloat(value);
  if (isNaN(n)) return value;
  return new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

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

function LockIcon({ locked }: { locked: boolean }) {
  return locked ? (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </svg>
  );
}

const PO_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  issued: 'Issued',
  partially_received: 'Part. Received',
  received: 'Received',
  cancelled: 'Cancelled',
};

const PO_STATUS_COLORS: Record<string, string> = {
  draft: '#94a3b8',
  issued: '#3b82f6',
  partially_received: '#f97316',
  received: '#16a34a',
  cancelled: '#ef4444',
};

interface CostCodeRow {
  code: string;
  name: string;
  trade: string;
  allocatedAmount: string;
}

const EMPTY_ROW: CostCodeRow = { code: '', name: '', trade: '', allocatedAmount: '' };

export function BudgetPage() {
  const { id } = useParams<{ id: string }>();
  const jobId = parseInt(id!, 10);
  const navigate = useNavigate();

  const [job, setJob] = useState<Job | null>(null);
  const [locked, setLocked] = useState(() => localStorage.getItem(`budget-locked-${jobId}`) === 'true');
  const [suppliersById, setSuppliersById] = useState<Record<number, Supplier>>({});
  const { budget, costCodes, loading, error, createCostCode, updateCostCode, deleteCostCode } = useBudget(jobId);
  const { exportToExcel, exporting, exportPath, exportError, clearExport } = useBudgetExport();

  // Editable row values keyed by cost code id
  const [rowValues, setRowValues] = useState<Record<number, CostCodeRow>>({});
  const [savingIds, setSavingIds] = useState<Set<number | 'new'>>(new Set());
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [newRow, setNewRow] = useState<CostCodeRow>(EMPTY_ROW);
  const [focusedAllocated, setFocusedAllocated] = useState<number | 'new' | null>(null);

  // Delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // PO dropdown state (locked mode)
  const [expandedCostCodeId, setExpandedCostCodeId] = useState<number | null>(null);
  const [posByCostCode, setPosByCostCode] = useState<Record<number, PurchaseOrder[]>>({});
  const [loadingPOs, setLoadingPOs] = useState<Set<number>>(new Set());

  useEffect(() => {
    jobsApi.get(jobId).then(setJob).catch(() => {});
    suppliersApi.list().then(list => {
      const map: Record<number, Supplier> = {};
      list.forEach(s => { map[s.id] = s; });
      setSuppliersById(map);
    }).catch(() => {});
  }, [jobId]);

  // Sync row values when costCodes change
  useEffect(() => {
    setRowValues(prev => {
      const next: Record<number, CostCodeRow> = {};
      costCodes.forEach(cc => {
        next[cc.id] = prev[cc.id] ?? {
          code: cc.code,
          name: cc.name,
          trade: cc.trade ?? '',
          allocatedAmount: String(cc.allocatedAmount),
        };
      });
      return next;
    });
  }, [costCodes]);

  // Close dropdown when unlocking
  useEffect(() => {
    if (!locked) setExpandedCostCodeId(null);
  }, [locked]);

  const setRowField = (id: number, field: keyof CostCodeRow, value: string) => {
    setRowValues(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  };

  const setRowError = (id: number | 'new', msg: string) =>
    setRowErrors(prev => ({ ...prev, [String(id)]: msg }));
  const clearRowError = (id: number | 'new') =>
    setRowErrors(prev => { const n = { ...prev }; delete n[String(id)]; return n; });

  const isDirty = useCallback((id: number) => {
    const row = rowValues[id];
    const cc = costCodes.find(c => c.id === id);
    if (!row || !cc) return false;
    return (
      row.code !== cc.code ||
      row.name !== cc.name ||
      row.trade !== (cc.trade ?? '') ||
      parseFloat(row.allocatedAmount) !== cc.allocatedAmount
    );
  }, [rowValues, costCodes]);

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const updateCostCodeRef = useRef(updateCostCode);
  updateCostCodeRef.current = updateCostCode;

  const handleSaveRow = useCallback(async (id: number) => {
    if (!isDirtyRef.current(id)) return;
    const row = rowValues[id];
    const cc = costCodes.find(c => c.id === id);
    if (!row || !cc) return;
    clearRowError(id);
    setSavingIds(prev => new Set(prev).add(id));
    try {
      await updateCostCodeRef.current(id, {
        budgetId: cc.budgetId,
        code: row.code,
        name: row.name,
        trade: row.trade || null,
        allocatedAmount: parseFloat(row.allocatedAmount) || 0,
      });
    } catch (e) {
      setRowError(id, String(e));
    } finally {
      setSavingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
    }
  }, [rowValues, costCodes]);

  const handleSaveNewRow = useCallback(async () => {
    if (!newRow.code.trim() && !newRow.name.trim()) return;
    if (!budget) return;
    clearRowError('new');
    setSavingIds(prev => new Set(prev).add('new'));
    try {
      await createCostCode({
        budgetId: budget.id,
        code: newRow.code,
        name: newRow.name,
        trade: newRow.trade || null,
        allocatedAmount: parseFloat(newRow.allocatedAmount) || 0,
      });
      setNewRow(EMPTY_ROW);
    } catch (e) {
      setRowError('new', String(e));
    } finally {
      setSavingIds(prev => { const n = new Set(prev); n.delete('new'); return n; });
    }
  }, [newRow, budget, createCostCode]);

  const handleDelete = async (id: number) => {
    clearRowError(id);
    setConfirmDeleteId(null);
    setSavingIds(prev => new Set(prev).add(id));
    try {
      await deleteCostCode(id);
    } catch (e) {
      setRowError(id, String(e));
    } finally {
      setSavingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
    }
  };

  const handleTogglePODropdown = async (costCodeId: number) => {
    if (expandedCostCodeId === costCodeId) {
      setExpandedCostCodeId(null);
      return;
    }
    setExpandedCostCodeId(costCodeId);
    if (posByCostCode[costCodeId] !== undefined) return;
    setLoadingPOs(prev => new Set(prev).add(costCodeId));
    try {
      const pos = await purchaseOrdersApi.listByCostCode(costCodeId);
      setPosByCostCode(prev => ({ ...prev, [costCodeId]: pos }));
    } catch {
      setPosByCostCode(prev => ({ ...prev, [costCodeId]: [] }));
    } finally {
      setLoadingPOs(prev => { const n = new Set(prev); n.delete(costCodeId); return n; });
    }
  };

  if (loading) return <div className="loading">Loading budget…</div>;
  if (error) return <div className="error-msg" style={{ margin: 24 }}>{error}</div>;
  if (!budget) return null;

  const totalAllocated = costCodes.reduce((s, cc) => s + cc.allocatedAmount, 0);
  const totalCommitted = costCodes.reduce((s, cc) => s + cc.committedAmount, 0);
  const totalActual = costCodes.reduce((s, cc) => s + cc.actualAmount, 0);

  return (
    <>
      {job && <JobContextBanner job={job} />}

      <div className="page-header">
        <h1 className="page-title">Budget</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`btn ${locked ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setLocked(l => {
              const next = !l;
              localStorage.setItem(`budget-locked-${jobId}`, String(next));
              return next;
            })}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <LockIcon locked={locked} />
            {locked ? 'Locked' : 'Lock Budget'}
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => { void exportToExcel(jobId); }}
            disabled={exporting}
          >
            {exporting ? 'Exporting…' : 'Export Excel'}
          </button>
        </div>
      </div>

      {exportPath && (
        <div style={{ margin: '0 32px', padding: '8px 12px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, fontSize: 13, color: '#15803d', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Saved to {exportPath}</span>
          <button onClick={clearExport} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#15803d', fontSize: 16, lineHeight: 1 }}>×</button>
        </div>
      )}
      {exportError && (
        <div style={{ margin: '0 32px', padding: '8px 12px', background: '#fefce8', border: '1px solid #fde68a', borderRadius: 6, fontSize: 13, color: '#92400e', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{exportError}</span>
          <button onClick={clearExport} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#92400e', fontSize: 16, lineHeight: 1 }}>×</button>
        </div>
      )}

      <div className="page-body">
        {/* Stats cards */}
        <div className="budget-stats-row">
          <div className="budget-stat-card">
            <span className="budget-stat-label">Total Allocated</span>
            <span className="budget-stat-value">{formatCurrency(totalAllocated)}</span>
          </div>
          <div className="budget-stat-card">
            <span className="budget-stat-label">Total Committed</span>
            <span className="budget-stat-value">{formatCurrency(totalCommitted)}</span>
          </div>
          <div className="budget-stat-card">
            <span className="budget-stat-label">Total Actual</span>
            <span className="budget-stat-value">{formatCurrency(totalActual)}</span>
          </div>
        </div>

        {/* Cost codes table */}
        <div className="table-container">
          <div className="table-toolbar">
            <span style={{ fontWeight: 600, fontSize: 14, color: '#0f172a' }}>Cost Codes</span>
          </div>
          <table className="line-items-table">
            <thead>
              <tr>
                <th style={{ width: 100 }}>Code</th>
                <th>Name</th>
                <th style={{ width: 120 }}>Trade</th>
                <th style={{ textAlign: 'right', width: 130 }}>Allocated ($)</th>
                <th style={{ textAlign: 'right', width: 130 }}>Committed ($)</th>
                <th style={{ textAlign: 'right', width: 130 }}>Actual ($)</th>
                <th style={{ textAlign: 'right', width: 130 }}>Variance ($)</th>
                {!locked && <th style={{ width: 40 }}></th>}
              </tr>
            </thead>
            <tbody>
              {costCodes.map(cc => {
                const row = rowValues[cc.id] ?? { code: cc.code, name: cc.name, trade: cc.trade ?? '', allocatedAmount: String(cc.allocatedAmount) };
                const isSaving = savingIds.has(cc.id);
                const rowErr = rowErrors[String(cc.id)];
                const variance = cc.allocatedAmount - cc.committedAmount;
                const isExpanded = expandedCostCodeId === cc.id;
                const isConfirmingDelete = confirmDeleteId === cc.id;
                return (
                  <>
                    <tr
                      key={cc.id}
                      style={{
                        opacity: isSaving ? 0.6 : 1,
                        background: isConfirmingDelete ? '#fef2f2' : undefined,
                      }}
                      onBlur={(e) => {
                        if (locked) return;
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          if (isDirtyRef.current(cc.id)) void handleSaveRow(cc.id);
                        }
                      }}
                    >
                      <td>
                        {locked ? (
                          <span style={{ padding: '0 4px' }}>{cc.code}</span>
                        ) : (
                          <input
                            type="text"
                            value={row.code}
                            onChange={e => setRowField(cc.id, 'code', e.target.value)}
                            disabled={isSaving}
                            placeholder="01"
                            style={{ width: '100%' }}
                          />
                        )}
                      </td>
                      <td>
                        {locked ? (
                          <button
                            onClick={() => { void handleTogglePODropdown(cc.id); }}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: '0 4px',
                              cursor: 'pointer',
                              color: '#3b82f6',
                              fontWeight: 500,
                              fontSize: 'inherit',
                              textAlign: 'left',
                              textDecoration: isExpanded ? 'underline' : 'none',
                            }}
                          >
                            {cc.name}
                          </button>
                        ) : (
                          <input
                            type="text"
                            value={row.name}
                            onChange={e => setRowField(cc.id, 'name', e.target.value)}
                            disabled={isSaving}
                            placeholder="e.g. Earthworks"
                            style={{ width: '100%' }}
                          />
                        )}
                      </td>
                      <td>
                        {locked ? (
                          <span style={{ padding: '0 4px', color: '#64748b' }}>{cc.trade ?? '—'}</span>
                        ) : (
                          <input
                            type="text"
                            value={row.trade}
                            onChange={e => setRowField(cc.id, 'trade', e.target.value)}
                            disabled={isSaving}
                            placeholder="e.g. Civil"
                            style={{ width: '100%' }}
                          />
                        )}
                      </td>
                      <td>
                        {locked ? (
                          <span className="currency">{formatCurrency(cc.allocatedAmount)}</span>
                        ) : (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={focusedAllocated === cc.id ? row.allocatedAmount : formatPriceInput(row.allocatedAmount)}
                            onFocus={() => setFocusedAllocated(cc.id)}
                            onChange={e => setRowField(cc.id, 'allocatedAmount', e.target.value.replace(/[^0-9.]/g, ''))}
                            onBlur={() => setFocusedAllocated(null)}
                            disabled={isSaving}
                            style={{ textAlign: 'right', width: '100%' }}
                          />
                        )}
                      </td>
                      <td className="currency" style={{ color: '#64748b' }}>
                        {formatCurrency(cc.committedAmount)}
                      </td>
                      <td className="currency" style={{ color: '#64748b' }}>
                        {formatCurrency(cc.actualAmount)}
                      </td>
                      <td className="currency" style={{ color: variance < 0 ? '#ef4444' : '#16a34a', fontWeight: 600 }}>
                        {formatCurrency(variance)}
                      </td>
                      {!locked && (
                        <td>
                          {isConfirmingDelete ? (
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center', whiteSpace: 'nowrap' }}>
                              <button
                                className="btn btn-sm"
                                style={{ background: '#ef4444', color: '#fff', border: 'none', fontSize: 11, padding: '2px 8px' }}
                                onClick={() => { void handleDelete(cc.id); }}
                              >
                                Delete
                              </button>
                              <button
                                className="btn btn-ghost btn-sm"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              className="btn btn-ghost btn-sm"
                              style={{ color: '#ef4444' }}
                              onClick={() => setConfirmDeleteId(cc.id)}
                              disabled={isSaving}
                              title="Delete cost code"
                            >
                              <TrashIcon />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                    {isConfirmingDelete && !locked && (
                      <tr key={`${cc.id}-confirm`}>
                        <td colSpan={8} style={{ padding: '4px 8px', background: '#fef2f2', fontSize: 12, color: '#991b1b' }}>
                          Delete "{cc.name}"? This cannot be undone.
                        </td>
                      </tr>
                    )}
                    {isExpanded && locked && (
                      <tr key={`${cc.id}-pos`}>
                        <td colSpan={8} style={{ padding: 0, background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                          {loadingPOs.has(cc.id) ? (
                            <div style={{ padding: '12px 16px', color: '#64748b', fontSize: 13 }}>Loading purchase orders…</div>
                          ) : (posByCostCode[cc.id] ?? []).length === 0 ? (
                            <div style={{ padding: '12px 16px', color: '#94a3b8', fontSize: 13 }}>No purchase orders linked to this cost code.</div>
                          ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                              <thead>
                                <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                                  <th style={{ padding: '6px 16px', textAlign: 'left', fontWeight: 600, color: '#64748b', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.4px' }}>PO Number</th>
                                  <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: 600, color: '#64748b', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.4px' }}>Supplier</th>
                                  <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: 600, color: '#64748b', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.4px' }}>Status</th>
                                  <th style={{ padding: '6px 16px', textAlign: 'right', fontWeight: 600, color: '#64748b', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.4px' }}>Total</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(posByCostCode[cc.id] ?? []).map(po => (
                                  <tr
                                    key={po.id}
                                    onClick={() => navigate(`/jobs/${jobId}/purchase-orders/${po.id}`)}
                                    style={{ cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
                                    onMouseEnter={e => (e.currentTarget.style.background = '#eff6ff')}
                                    onMouseLeave={e => (e.currentTarget.style.background = '')}
                                  >
                                    <td style={{ padding: '8px 16px', color: '#3b82f6', fontWeight: 500 }}>{po.poNumber}</td>
                                    <td style={{ padding: '8px 8px', color: '#0f172a' }}>
                                      {po.supplierId ? (suppliersById[po.supplierId]?.name ?? '—') : '—'}
                                    </td>
                                    <td style={{ padding: '8px 8px' }}>
                                      <span style={{
                                        display: 'inline-block',
                                        padding: '2px 8px',
                                        borderRadius: 4,
                                        fontSize: 11,
                                        fontWeight: 600,
                                        background: `${PO_STATUS_COLORS[po.status]}20`,
                                        color: PO_STATUS_COLORS[po.status],
                                      }}>
                                        {PO_STATUS_LABELS[po.status] ?? po.status}
                                      </span>
                                    </td>
                                    <td style={{ padding: '8px 16px', textAlign: 'right', fontWeight: 600, color: '#0f172a' }}>{formatCurrency(po.totalAmount)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                    {rowErr && (
                      <tr key={`${cc.id}-err`}>
                        <td colSpan={locked ? 7 : 8} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
                          {rowErr}
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}

              {/* Blank new row — only shown when unlocked */}
              {!locked && (() => {
                const isNewSaving = savingIds.has('new');
                const newRowErr = rowErrors['new'];
                return (
                  <>
                    <tr
                      style={{ opacity: isNewSaving ? 0.6 : 1 }}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          if (newRow.code.trim() || newRow.name.trim()) void handleSaveNewRow();
                        }
                      }}
                    >
                      <td>
                        <input
                          type="text"
                          value={newRow.code}
                          onChange={e => setNewRow(prev => ({ ...prev, code: e.target.value }))}
                          disabled={isNewSaving}
                          placeholder="01"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={newRow.name}
                          onChange={e => setNewRow(prev => ({ ...prev, name: e.target.value }))}
                          disabled={isNewSaving}
                          placeholder="e.g. Earthworks"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={newRow.trade}
                          onChange={e => setNewRow(prev => ({ ...prev, trade: e.target.value }))}
                          disabled={isNewSaving}
                          placeholder="e.g. Civil"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={focusedAllocated === 'new' ? newRow.allocatedAmount : formatPriceInput(newRow.allocatedAmount)}
                          onFocus={() => setFocusedAllocated('new')}
                          onChange={e => setNewRow(prev => ({ ...prev, allocatedAmount: e.target.value.replace(/[^0-9.]/g, '') }))}
                          onBlur={() => setFocusedAllocated(null)}
                          disabled={isNewSaving}
                          placeholder="0.00"
                          style={{ textAlign: 'right', width: '100%' }}
                        />
                      </td>
                      <td className="currency" style={{ color: '#94a3b8' }}>—</td>
                      <td className="currency" style={{ color: '#94a3b8' }}>—</td>
                      <td className="currency" style={{ color: '#94a3b8' }}>—</td>
                      <td></td>
                    </tr>
                    {newRowErr && (
                      <tr>
                        <td colSpan={8} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
                          {newRowErr}
                        </td>
                      </tr>
                    )}
                  </>
                );
              })()}
            </tbody>
            {costCodes.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3} style={{ textAlign: 'right', fontWeight: 600, color: '#64748b', fontSize: 13 }}>
                    Total
                  </td>
                  <td className="currency" style={{ fontWeight: 700 }}>{formatCurrency(totalAllocated)}</td>
                  <td className="currency" style={{ fontWeight: 700 }}>{formatCurrency(totalCommitted)}</td>
                  <td className="currency" style={{ fontWeight: 700 }}>{formatCurrency(totalActual)}</td>
                  <td className="currency" style={{ fontWeight: 700, color: totalAllocated - totalCommitted < 0 ? '#ef4444' : '#16a34a' }}>
                    {formatCurrency(totalAllocated - totalCommitted)}
                  </td>
                  {!locked && <td></td>}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </>
  );
}
