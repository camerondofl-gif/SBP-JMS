import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { jobsApi } from '@/jobs/api';
import { useBudget } from '../hooks/useBudget';
import { JobContextBanner } from '@/shared/components/JobContextBanner';
import { formatCurrency } from '@/shared/components/CurrencyCell';
import type { Job } from '@/types';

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

  const [job, setJob] = useState<Job | null>(null);
  const { budget, costCodes, loading, error, updateBudgetTotal, createCostCode, updateCostCode, deleteCostCode } = useBudget(jobId);

  // Editable row values keyed by cost code id
  const [rowValues, setRowValues] = useState<Record<number, CostCodeRow>>({});
  const [savingIds, setSavingIds] = useState<Set<number | 'new'>>(new Set());
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [newRow, setNewRow] = useState<CostCodeRow>(EMPTY_ROW);

  // Budget total editing
  const [totalInput, setTotalInput] = useState('');
  const [savingTotal, setSavingTotal] = useState(false);
  const [totalError, setTotalError] = useState<string | null>(null);

  useEffect(() => {
    jobsApi.get(jobId).then(setJob).catch(() => {});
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

  useEffect(() => {
    if (budget) setTotalInput(String(budget.totalAmount));
  }, [budget]);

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

  // Stable ref wrappers
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const updateCostCodeRef = useRef(updateCostCode);
  updateCostCodeRef.current = updateCostCode;

  const handleSaveTotal = async () => {
    if (!budget) return;
    setSavingTotal(true);
    setTotalError(null);
    try {
      await updateBudgetTotal(parseFloat(totalInput) || 0);
    } catch (e) {
      setTotalError(String(e));
    } finally {
      setSavingTotal(false);
    }
  };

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
    setSavingIds(prev => new Set(prev).add(id));
    try {
      await deleteCostCode(id);
    } catch (e) {
      setRowError(id, String(e));
    } finally {
      setSavingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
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
      </div>

      <div className="page-body">
        {/* Budget total card */}
        <div className="po-header-card">
          <div className="po-header-grid">
            <div className="po-header-field">
              <label>Total Budget</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={totalInput}
                  onChange={e => setTotalInput(e.target.value)}
                  onBlur={() => { void handleSaveTotal(); }}
                  disabled={savingTotal}
                  style={{ width: 160, fontSize: 18, fontWeight: 700, color: '#f97316' }}
                />
                {savingTotal && <span style={{ fontSize: 12, color: '#94a3b8' }}>Saving…</span>}
              </div>
              {totalError && <p style={{ color: '#ef4444', fontSize: 12, marginTop: 4 }}>{totalError}</p>}
            </div>
            <div className="po-header-field">
              <label>Total Allocated</label>
              <p style={{ fontWeight: 600 }}>{formatCurrency(totalAllocated)}</p>
            </div>
            <div className="po-header-field">
              <label>Total Committed</label>
              <p style={{ fontWeight: 600 }}>{formatCurrency(totalCommitted)}</p>
            </div>
            <div className="po-header-field">
              <label>Total Actual</label>
              <p style={{ fontWeight: 600 }}>{formatCurrency(totalActual)}</p>
            </div>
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
                <th style={{ width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {costCodes.map(cc => {
                const row = rowValues[cc.id] ?? { code: cc.code, name: cc.name, trade: cc.trade ?? '', allocatedAmount: String(cc.allocatedAmount) };
                const isSaving = savingIds.has(cc.id);
                const rowErr = rowErrors[String(cc.id)];
                const variance = cc.allocatedAmount - cc.committedAmount;
                return (
                  <>
                    <tr
                      key={cc.id}
                      style={{ opacity: isSaving ? 0.6 : 1 }}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          if (isDirtyRef.current(cc.id)) void handleSaveRow(cc.id);
                        }
                      }}
                    >
                      <td>
                        <input
                          type="text"
                          value={row.code}
                          onChange={e => setRowField(cc.id, 'code', e.target.value)}
                          disabled={isSaving}
                          placeholder="01"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={row.name}
                          onChange={e => setRowField(cc.id, 'name', e.target.value)}
                          disabled={isSaving}
                          placeholder="e.g. Earthworks"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={row.trade}
                          onChange={e => setRowField(cc.id, 'trade', e.target.value)}
                          disabled={isSaving}
                          placeholder="e.g. Civil"
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.allocatedAmount}
                          onChange={e => setRowField(cc.id, 'allocatedAmount', e.target.value)}
                          disabled={isSaving}
                          style={{ textAlign: 'right', width: '100%' }}
                        />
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
                      <td>
                        <button
                          className="btn btn-ghost btn-sm"
                          style={{ color: '#ef4444' }}
                          onClick={() => { void handleDelete(cc.id); }}
                          disabled={isSaving}
                          title="Delete cost code"
                        >
                          <TrashIcon />
                        </button>
                      </td>
                    </tr>
                    {rowErr && (
                      <tr key={`${cc.id}-err`}>
                        <td colSpan={8} style={{ padding: '2px 8px', color: '#ef4444', fontSize: 12 }}>
                          {rowErr}
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}

              {/* Blank new row */}
              {(() => {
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
                          type="number"
                          min="0"
                          step="0.01"
                          value={newRow.allocatedAmount}
                          onChange={e => setNewRow(prev => ({ ...prev, allocatedAmount: e.target.value }))}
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
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </>
  );
}
