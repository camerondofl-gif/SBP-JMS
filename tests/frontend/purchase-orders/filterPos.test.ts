import { filterPurchaseOrders, type POFilters } from '@/purchase-orders/filterPos';
import type { PurchaseOrder, LineItem } from '@/types';

function po(overrides: Partial<PurchaseOrder> = {}): PurchaseOrder {
  return {
    id: 1,
    jobId: 1,
    poNumber: 'PO100-001',
    supplierId: 1,
    status: 'draft',
    issuedDate: null,
    totalAmount: 0,
    notes: null,
    supplierInvoiceRef: null,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

function lineItem(overrides: Partial<LineItem> = {}): LineItem {
  return {
    id: 1,
    purchaseOrderId: 1,
    description: '',
    quantity: 1,
    unitPrice: 1,
    unit: null,
    costCodeId: null,
    receivedQuantity: 0,
    ...overrides,
  };
}

const emptyFilters: POFilters = {
  search: '',
  statuses: [],
  supplierIds: [],
  dateFrom: null,
  dateTo: null,
};

describe('filterPurchaseOrders', () => {
  it('returns all POs when no filters are active', () => {
    const pos = [po({ id: 1 }), po({ id: 2 })];
    expect(filterPurchaseOrders(pos, emptyFilters, {})).toEqual(pos);
  });

  it('filters by status', () => {
    const pos = [po({ id: 1, status: 'draft' }), po({ id: 2, status: 'issued' })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, statuses: ['issued'] }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('filters by supplier', () => {
    const pos = [po({ id: 1, supplierId: 1 }), po({ id: 2, supplierId: 2 })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, supplierIds: [2] }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('excludes POs with no supplier when a supplier filter is active', () => {
    const pos = [po({ id: 1, supplierId: null }), po({ id: 2, supplierId: 2 })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, supplierIds: [2] }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('filters by issued date range inclusively', () => {
    const pos = [
      po({ id: 1, issuedDate: '2026-01-01' }),
      po({ id: 2, issuedDate: '2026-02-15' }),
      po({ id: 3, issuedDate: '2026-03-01' }),
    ];
    const result = filterPurchaseOrders(
      pos,
      { ...emptyFilters, dateFrom: '2026-02-01', dateTo: '2026-02-28' },
      {},
    );
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('excludes POs with no issued date once a date filter is active', () => {
    const pos = [po({ id: 1, issuedDate: null }), po({ id: 2, issuedDate: '2026-02-15' })];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, dateFrom: '2026-01-01' }, {});
    expect(result.map((p) => p.id)).toEqual([2]);
  });

  it('filters by keyword against PO number, notes, and invoice ref', () => {
    const pos = [
      po({ id: 1, poNumber: 'PO100-001', notes: null, supplierInvoiceRef: null }),
      po({ id: 2, poNumber: 'PO100-002', notes: 'urgent reorder', supplierInvoiceRef: null }),
      po({ id: 3, poNumber: 'PO100-003', notes: null, supplierInvoiceRef: 'INV-URGENT-9' }),
    ];
    const result = filterPurchaseOrders(pos, { ...emptyFilters, search: 'urgent' }, {});
    expect(result.map((p) => p.id).sort()).toEqual([2, 3]);
  });

  it('filters by keyword against line item descriptions', () => {
    const pos = [po({ id: 1 }), po({ id: 2 })];
    const lineItemsByPoId = {
      1: [lineItem({ description: 'concrete mix' })],
      2: [lineItem({ description: 'timber framing' })],
    };
    const result = filterPurchaseOrders(pos, { ...emptyFilters, search: 'concrete' }, lineItemsByPoId);
    expect(result.map((p) => p.id)).toEqual([1]);
  });

  it('combines multiple filters with AND semantics', () => {
    const pos = [
      po({ id: 1, status: 'issued', supplierId: 1, issuedDate: '2026-02-10' }),
      po({ id: 2, status: 'issued', supplierId: 2, issuedDate: '2026-02-10' }),
    ];
    const result = filterPurchaseOrders(
      pos,
      { ...emptyFilters, statuses: ['issued'], supplierIds: [1] },
      {},
    );
    expect(result.map((p) => p.id)).toEqual([1]);
  });
});
