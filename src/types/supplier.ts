export interface Supplier {
  id: number;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  abn: string | null;
  tradeIds: number[];
  createdAt: string;
  updatedAt: string;
}

export type NewSupplier = Omit<Supplier, "id" | "createdAt" | "updatedAt">;
