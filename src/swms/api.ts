import { invoke } from "@tauri-apps/api/core";
import type {
  AppSetting,
  BulkSwmsEmailResult,
  NewSubcontractorSwms,
  NewSwms,
  NewSwmsChecklistItem,
  NewSwmsReviewItem,
  NewSwmsTask,
  NewSwmsTaskItem,
  SubcontractorSwms,
  Swms,
  SwmsChecklistItem,
  SwmsReviewItem,
  SwmsTask,
  SwmsTaskItem,
  SwmsTaskWithItems,
} from "@/types";

export const swmsApi = {
  listByJob: (jobId: number): Promise<Swms[]> => invoke("list_swms", { jobId }),
  get: (id: number): Promise<Swms> => invoke("get_swms", { id }),
  create: (swms: NewSwms): Promise<Swms> => invoke("create_swms", { swms }),
  update: (id: number, swms: NewSwms): Promise<Swms> => invoke("update_swms", { id, swms }),
  delete: (id: number): Promise<void> => invoke("delete_swms", { id }),
  setTasks: (swmsId: number, taskIds: number[]): Promise<void> =>
    invoke("set_swms_tasks", { swmsId, taskIds }),
  listTasks: (swmsId: number): Promise<SwmsTaskWithItems[]> =>
    invoke("list_swms_tasks", { swmsId }),
  exportToPdf: (swmsId: number): Promise<string> => invoke("export_swms_to_pdf", { swmsId }),
};

export const swmsTaskLibraryApi = {
  list: (): Promise<SwmsTaskWithItems[]> => invoke("list_swms_task_library"),
  createTask: (task: NewSwmsTask): Promise<SwmsTask> => invoke("create_swms_task", { task }),
  updateTask: (id: number, task: NewSwmsTask): Promise<SwmsTask> =>
    invoke("update_swms_task", { id, task }),
  deleteTask: (id: number): Promise<void> => invoke("delete_swms_task", { id }),
  createItem: (item: NewSwmsTaskItem): Promise<SwmsTaskItem> =>
    invoke("create_swms_task_item", { item }),
  updateItem: (id: number, item: NewSwmsTaskItem): Promise<SwmsTaskItem> =>
    invoke("update_swms_task_item", { id, item }),
  deleteItem: (id: number): Promise<void> => invoke("delete_swms_task_item", { id }),
};

export const subcontractorSwmsApi = {
  listByJob: (jobId: number): Promise<SubcontractorSwms[]> =>
    invoke("list_subcontractor_swms", { jobId }),
  get: (id: number): Promise<SubcontractorSwms> => invoke("get_subcontractor_swms", { id }),
  create: (sub: NewSubcontractorSwms): Promise<SubcontractorSwms> =>
    invoke("create_subcontractor_swms", { sub }),
  update: (id: number, sub: NewSubcontractorSwms): Promise<SubcontractorSwms> =>
    invoke("update_subcontractor_swms", { id, sub }),
  delete: (id: number): Promise<void> => invoke("delete_subcontractor_swms", { id }),
  requestByEmail: (subId: number): Promise<void> =>
    invoke("open_swms_request_email", { subId }),
  pickAndStoreFile: (subId: number): Promise<string | null> =>
    invoke("pick_and_store_subcontractor_swms", { subId }),
  bulkRequestByEmail: (subIds: number[], followUp: boolean): Promise<BulkSwmsEmailResult> =>
    invoke("open_swms_bulk_request_email", { subIds, followUp }),
};

export const swmsChecklistApi = {
  list: (): Promise<SwmsChecklistItem[]> => invoke("list_swms_checklist_items"),
  create: (item: NewSwmsChecklistItem): Promise<SwmsChecklistItem> =>
    invoke("create_swms_checklist_item", { item }),
  update: (id: number, item: NewSwmsChecklistItem): Promise<SwmsChecklistItem> =>
    invoke("update_swms_checklist_item", { id, item }),
  delete: (id: number): Promise<void> => invoke("delete_swms_checklist_item", { id }),
};

export const swmsReviewApi = {
  save: (
    subcontractorSwmsId: number,
    outcome: "approved" | "rejected",
    reviewedBy: string | null,
    items: NewSwmsReviewItem[],
  ): Promise<SubcontractorSwms> =>
    invoke("save_swms_review", { subcontractorSwmsId, outcome, reviewedBy, items }),
  listItems: (subcontractorSwmsId: number): Promise<SwmsReviewItem[]> =>
    invoke("list_swms_review_items", { subcontractorSwmsId }),
};

export const settingsApi = {
  get: (key: string): Promise<string | null> => invoke("get_setting", { key }),
  set: (key: string, value: string): Promise<void> => invoke("set_setting", { key, value }),
  list: (): Promise<AppSetting[]> => invoke("list_settings"),
};

export const jobFolderApi = {
  resolve: (jobId: number): Promise<string> => invoke("resolve_job_folder", { jobId }),
  openPath: (path: string): Promise<void> => invoke("open_path", { path }),
};
