export interface DashboardKpis {
  activeJobsCount: number;
  openPosCount: number;
  posValueThisMonth: number;
}

export interface RecentPurchaseOrder {
  id: number;
  poNumber: string;
  status: string;
  totalAmount: number;
  createdAt: string;
  jobId: number;
  supplierName: string | null;
}

export interface DashboardTask {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  barColor: string | null;
  jobId: number;
  jobName: string;
  versionName: string;
}
