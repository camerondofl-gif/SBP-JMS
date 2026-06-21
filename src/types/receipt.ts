export interface Receipt {
  id: number;
  purchaseOrderId: number;
  invoiceReference: string | null;
  date: string;
  totalExTax: number;
  createdAt: string;
  updatedAt: string;
}

/** Per-line-item quantity claimed in a single receipt event. */
export interface NewReceiptLine {
  lineItemId: number;
  quantity: number;
}

export interface NewReceipt {
  purchaseOrderId: number;
  invoiceReference: string | null;
  date: string;
  lines: NewReceiptLine[];
}
