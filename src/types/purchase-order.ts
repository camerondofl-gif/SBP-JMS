export interface PurchaseOrder {
  id: number;
  jobId: number;
  poNumber: string;
  supplierId: number;
  costCodeId: number | null;
  status: POStatus;
  issuedDate: string | null;
  totalAmount: number;
  notes: string | null;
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
}

export type POStatus = "draft" | "issued" | "partially_received" | "received" | "cancelled";

export type NewPurchaseOrder = Omit<PurchaseOrder, "id" | "createdAt" | "updatedAt">;
export type NewLineItem = Omit<LineItem, "id">;
