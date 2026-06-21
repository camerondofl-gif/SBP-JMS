export interface PurchaseOrder {
  id: number;
  jobId: number;
  poNumber: string;
  supplierId: number | null;
  status: POStatus;
  issuedDate: string | null;
  totalAmount: number; // computed from line_items, not stored in DB
  notes: string | null;
  supplierInvoiceRef: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LineItem {
  id: number;
  purchaseOrderId: number;
  description: string;
  quantity: number;
  unitPrice: number;
  unit: string | null;
  costCodeId: number | null;
  receivedQuantity: number;
}

export type POStatus = "draft" | "issued" | "partially_received" | "received" | "cancelled";

export type NewPurchaseOrder = Omit<PurchaseOrder, "id" | "createdAt" | "updatedAt" | "totalAmount" | "poNumber">;
export type NewLineItem = Omit<LineItem, "id">;
