import { invoke } from "@tauri-apps/api/core";
import type { Budget, CostCode, NewBudget, NewCostCode } from "@/types";

export const budgetsApi = {
  listByJob: (jobId: number): Promise<Budget[]> => invoke("list_budgets", { jobId }),
  get: (id: number): Promise<Budget> => invoke("get_budget", { id }),
  getOrCreateByJob: (jobId: number): Promise<Budget> => invoke("get_or_create_budget", { jobId }),
  create: (budget: NewBudget): Promise<Budget> => invoke("create_budget", { budget }),
  update: (id: number, budget: Partial<NewBudget>): Promise<Budget> =>
    invoke("update_budget", { id, budget }),
  delete: (id: number): Promise<void> => invoke("delete_budget", { id }),
};

export const costCodesApi = {
  listByBudget: (budgetId: number): Promise<CostCode[]> =>
    invoke("list_cost_codes", { budgetId }),
  listByJob: (jobId: number): Promise<CostCode[]> =>
    invoke("list_cost_codes_by_job", { jobId }),
  create: (costCode: NewCostCode): Promise<CostCode> => invoke("create_cost_code", { costCode }),
  update: (id: number, costCode: Partial<NewCostCode>): Promise<CostCode> =>
    invoke("update_cost_code", { id, costCode }),
  delete: (id: number): Promise<void> => invoke("delete_cost_code", { id }),
};
