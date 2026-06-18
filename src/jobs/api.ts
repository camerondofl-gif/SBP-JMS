import { invoke } from "@tauri-apps/api/core";
import type { Job, NewJob } from "@/types";

export const jobsApi = {
  list: (): Promise<Job[]> => invoke("list_jobs"),
  get: (id: number): Promise<Job> => invoke("get_job", { id }),
  create: (job: NewJob): Promise<Job> => invoke("create_job", { job }),
  update: (id: number, job: Partial<NewJob>): Promise<Job> => invoke("update_job", { id, job }),
  delete: (id: number): Promise<void> => invoke("delete_job", { id }),
};
