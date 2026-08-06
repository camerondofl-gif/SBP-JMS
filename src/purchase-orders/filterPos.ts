import type { PurchaseOrder, POStatus, LineItem } from '@/types';

export interface POFilters {
  search: string;
  statuses: POStatus[];
  supplierIds: number[];
  dateFrom: string | null;
  dateTo: string | null;
}

export function filterPurchaseOrders(
  pos: PurchaseOrder[],
  filters: POFilters,
  lineItemsByPoId: Record<number, LineItem[]>,
): PurchaseOrder[] {
  const search = filters.search.trim().toLowerCase();

  return pos.filter((po) => {
    if (filters.statuses.length > 0 && !filters.statuses.includes(po.status)) {
      return false;
    }

    if (filters.supplierIds.length > 0) {
      if (po.supplierId === null || !filters.supplierIds.includes(po.supplierId)) {
        return false;
      }
    }

    if (filters.dateFrom || filters.dateTo) {
      if (!po.issuedDate) return false;
      if (filters.dateFrom && po.issuedDate < filters.dateFrom) return false;
      if (filters.dateTo && po.issuedDate > filters.dateTo) return false;
    }

    if (search) {
      const lineItemText = (lineItemsByPoId[po.id] ?? []).map((li) => li.description).join(' ');
      const haystack = [po.poNumber, po.notes, po.supplierInvoiceRef, lineItemText]
        .filter((v): v is string => Boolean(v))
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}
