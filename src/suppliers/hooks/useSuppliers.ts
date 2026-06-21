import { useState, useEffect, useCallback } from 'react';
import { suppliersApi } from '../api';
import type { Supplier, NewSupplier } from '@/types';

export function useSuppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSuppliers = useCallback(async () => {
    try {
      setLoading(true);
      const data = await suppliersApi.list();
      setSuppliers(data);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSuppliers();
  }, [fetchSuppliers]);

  const createSupplier = async (supplier: NewSupplier) => {
    await suppliersApi.create(supplier);
    await fetchSuppliers();
  };

  const updateSupplier = async (id: number, supplier: Partial<NewSupplier>) => {
    await suppliersApi.update(id, supplier);
    await fetchSuppliers();
  };

  const deleteSupplier = async (id: number) => {
    await suppliersApi.delete(id);
    await fetchSuppliers();
  };

  return { suppliers, loading, error, createSupplier, updateSupplier, deleteSupplier, refetch: fetchSuppliers };
}
