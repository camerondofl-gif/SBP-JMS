import { useState, useEffect, useCallback } from 'react';
import { budgetsApi, costCodesApi } from '../api';
import type { Budget, CostCode, NewCostCode } from '@/types';

export function useBudget(jobId: number) {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [costCodes, setCostCodes] = useState<CostCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCostCodes = useCallback(async (budgetId: number) => {
    const codes = await costCodesApi.listByBudget(budgetId);
    setCostCodes(codes);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const b = await budgetsApi.getOrCreateByJob(jobId);
      setBudget(b);
      await fetchCostCodes(b.id);
    } catch (e: unknown) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [jobId, fetchCostCodes]);

  useEffect(() => { void load(); }, [load]);

  const updateBudgetTotal = useCallback(async (totalAmount: number) => {
    if (!budget) return;
    const updated = await budgetsApi.update(budget.id, { jobId, totalAmount });
    setBudget(updated);
  }, [budget, jobId]);

  const createCostCode = useCallback(async (costCode: NewCostCode): Promise<CostCode> => {
    const created = await costCodesApi.create(costCode);
    setCostCodes(prev => [...prev, created]);
    return created;
  }, []);

  const updateCostCode = useCallback(async (id: number, costCode: Partial<NewCostCode>): Promise<CostCode> => {
    const updated = await costCodesApi.update(id, costCode);
    setCostCodes(prev => prev.map(cc => cc.id === id ? updated : cc));
    return updated;
  }, []);

  const deleteCostCode = useCallback(async (id: number): Promise<void> => {
    await costCodesApi.delete(id);
    setCostCodes(prev => prev.filter(cc => cc.id !== id));
  }, []);

  const refetch = useCallback(async () => {
    if (budget) await fetchCostCodes(budget.id);
  }, [budget, fetchCostCodes]);

  return {
    budget,
    costCodes,
    loading,
    error,
    updateBudgetTotal,
    createCostCode,
    updateCostCode,
    deleteCostCode,
    refetch,
  };
}
