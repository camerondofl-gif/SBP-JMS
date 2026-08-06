import { invoke } from "@tauri-apps/api/core";
import type { PurchaseOrder, LineItem, NewPurchaseOrder, NewLineItem, Receipt, NewReceipt } from "@/types";

export const purchaseOrdersApi = {
  listByJob: (jobId: number): Promise<PurchaseOrder[]> =>
    invoke("list_purchase_orders", { jobId }),
  listByCostCode: (costCodeId: number): Promise<PurchaseOrder[]> =>
    invoke("list_purchase_orders_by_cost_code", { costCodeId }),
  get: (id: number): Promise<PurchaseOrder> => invoke("get_purchase_order", { id }),
  create: (po: NewPurchaseOrder): Promise<PurchaseOrder> => invoke("create_purchase_order", { po }),
  update: (id: number, po: NewPurchaseOrder): Promise<PurchaseOrder> =>
    invoke("update_purchase_order", { id, po }),
  delete: (id: number): Promise<void> => invoke("delete_purchase_order", { id }),
  sendEmail: (id: number): Promise<void> => invoke("send_po_email", { poId: id }),
};

export const lineItemsApi = {
  listByPO: (purchaseOrderId: number): Promise<LineItem[]> =>
    invoke("list_line_items", { purchaseOrderId }),
  listByJob: (jobId: number): Promise<LineItem[]> =>
    invoke("list_line_items_by_job", { jobId }),
  create: (lineItem: NewLineItem): Promise<LineItem> => invoke("create_line_item", { lineItem }),
  update: (id: number, lineItem: NewLineItem): Promise<LineItem> =>
    invoke("update_line_item", { id, lineItem }),
  delete: (id: number): Promise<void> => invoke("delete_line_item", { id }),
};

export const receiptsApi = {
  listByPO: (purchaseOrderId: number): Promise<Receipt[]> =>
    invoke("list_receipts", { purchaseOrderId }),
  create: (receipt: NewReceipt): Promise<Receipt> => invoke("create_receipt", { receipt }),
  update: (id: number, invoiceReference: string | null, date: string): Promise<Receipt> =>
    invoke("update_receipt", { id, invoiceReference, date }),
  delete: (id: number): Promise<void> => invoke("delete_receipt", { id }),
};
