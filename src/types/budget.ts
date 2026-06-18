export interface Budget {
  id: number;
  jobId: number;
  name: string;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CostCode {
  id: number;
  budgetId: number;
  code: string;
  description: string;
  allocatedAmount: number;
  committedAmount: number;
  actualAmount: number;
  tradeId: number | null;
}

export type NewBudget = Omit<Budget, "id" | "createdAt" | "updatedAt">;
export type NewCostCode = Omit<CostCode, "id">;
