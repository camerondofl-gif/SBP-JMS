export interface Supplier {
  id: number;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  abn: string | null;
  trades: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewSupplier = Omit<Supplier, "id" | "createdAt" | "updatedAt">;
