import { invoke } from "@tauri-apps/api/core";
import type { Supplier, NewSupplier } from "@/types";

export const suppliersApi = {
  list: (): Promise<Supplier[]> => invoke("list_suppliers"),
  get: (id: number): Promise<Supplier> => invoke("get_supplier", { id }),
  create: (supplier: NewSupplier): Promise<Supplier> => invoke("create_supplier", { supplier }),
  update: (id: number, supplier: Partial<NewSupplier>): Promise<Supplier> =>
    invoke("update_supplier", { id, supplier }),
  delete: (id: number): Promise<void> => invoke("delete_supplier", { id }),
};
