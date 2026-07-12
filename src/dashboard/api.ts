import { invoke } from "@tauri-apps/api/core";
import type { DashboardKpis, DashboardTask, RecentPurchaseOrder } from "@/types";

export const dashboardApi = {
  getKpis: (): Promise<DashboardKpis> => invoke("get_dashboard_kpis"),
  listRecentPos: (limit: number): Promise<RecentPurchaseOrder[]> =>
    invoke("list_recent_purchase_orders", { limit }),
  listTasksForDate: (date: string): Promise<DashboardTask[]> =>
    invoke("list_tasks_for_date", { date }),
};
