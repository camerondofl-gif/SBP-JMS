import { invoke } from "@tauri-apps/api/core";
import type { SiteProgressReport, NewSiteProgressReport } from "@/types";

export const siteProgressApi = {
  listByJob: (jobId: number): Promise<SiteProgressReport[]> =>
    invoke("list_site_progress_reports", { jobId }),
  get: (id: number): Promise<SiteProgressReport> => invoke("get_site_progress_report", { id }),
  create: (report: NewSiteProgressReport): Promise<SiteProgressReport> =>
    invoke("create_site_progress_report", { report }),
  delete: (id: number): Promise<void> => invoke("delete_site_progress_report", { id }),
};
