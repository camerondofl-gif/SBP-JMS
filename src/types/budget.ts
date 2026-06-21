export interface Budget {
  id: number;
  jobId: number;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CostCode {
  id: number;
  budgetId: number;
  code: string;
  name: string;
  trade: string | null;
  allocatedAmount: number;
  committedAmount: number;
  actualAmount: number;
}

export type NewBudget = Omit<Budget, "id" | "createdAt" | "updatedAt">;
export type NewCostCode = Omit<CostCode, "id" | "committedAmount" | "actualAmount">;
