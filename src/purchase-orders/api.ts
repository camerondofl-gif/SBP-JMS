import { invoke } from "@tauri-apps/api/core";
import type { PurchaseOrder, LineItem, NewPurchaseOrder, NewLineItem } from "@/types";

export const purchaseOrdersApi = {
  listByJob: (jobId: number): Promise<PurchaseOrder[]> =>
    invoke("list_purchase_orders", { jobId }),
  get: (id: number): Promise<PurchaseOrder> => invoke("get_purchase_order", { id }),
  create: (po: NewPurchaseOrder): Promise<PurchaseOrder> => invoke("create_purchase_order", { po }),
  update: (id: number, po: Partial<NewPurchaseOrder>): Promise<PurchaseOrder> =>
    invoke("update_purchase_order", { id, po }),
  delete: (id: number): Promise<void> => invoke("delete_purchase_order", { id }),
};

export const lineItemsApi = {
  listByPO: (purchaseOrderId: number): Promise<LineItem[]> =>
    invoke("list_line_items", { purchaseOrderId }),
  create: (lineItem: NewLineItem): Promise<LineItem> => invoke("create_line_item", { lineItem }),
  update: (id: number, lineItem: Partial<NewLineItem>): Promise<LineItem> =>
    invoke("update_line_item", { id, lineItem }),
  delete: (id: number): Promise<void> => invoke("delete_line_item", { id }),
};
