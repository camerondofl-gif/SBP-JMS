import { useState, useEffect, useCallback } from 'react';
import { purchaseOrdersApi, lineItemsApi } from '../api';
import type { PurchaseOrder, LineItem, NewPurchaseOrder, NewLineItem } from '@/types';

export function usePurchaseOrders(jobId: number) {
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPos = useCallback(async () => {
    try {
      setLoading(true);
      const data = await purchaseOrdersApi.listByJob(jobId);
      setPos(data);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void fetchPos();
  }, [fetchPos]);

  const createPO = async (po: NewPurchaseOrder) => {
    const created = await purchaseOrdersApi.create(po);
    await fetchPos();
    return created;
  };

  const updatePO = async (id: number, po: NewPurchaseOrder) => {
    await purchaseOrdersApi.update(id, po);
    await fetchPos();
  };

  const deletePO = async (id: number) => {
    await purchaseOrdersApi.delete(id);
    await fetchPos();
  };

  return { pos, loading, error, createPO, updatePO, deletePO, refetch: fetchPos };
}

export function usePurchaseOrderDetail(poId: number) {
  const [po, setPo] = useState<PurchaseOrder | null>(null);
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [poData, liData] = await Promise.all([
        purchaseOrdersApi.get(poId),
        lineItemsApi.listByPO(poId),
      ]);
      setPo(poData);
      setLineItems(liData);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [poId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const addLineItem = async (li: NewLineItem) => {
    await lineItemsApi.create(li);
    await fetchData();
  };

  const updateLineItem = async (id: number, li: NewLineItem) => {
    await lineItemsApi.update(id, li);
    await fetchData();
  };

  const deleteLineItem = async (id: number) => {
    await lineItemsApi.delete(id);
    await fetchData();
  };

  return { po, lineItems, loading, error, addLineItem, updateLineItem, deleteLineItem, refetch: fetchData };
}
