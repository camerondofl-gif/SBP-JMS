import { invoke } from "@tauri-apps/api/core";
import type {
  BulkTaskUpdate,
  NewProgrammeTask,
  NewProgrammeVersion,
  NewTaskDependency,
  ProgrammeTask,
  ProgrammeVersion,
  TaskDependency,
} from "../types";

export const programmeVersionsApi = {
  list: (jobId: number): Promise<ProgrammeVersion[]> =>
    invoke("list_programme_versions", { jobId }),

  create: (version: NewProgrammeVersion): Promise<ProgrammeVersion> =>
    invoke("create_programme_version", { version }),

  update: (id: number, version: NewProgrammeVersion): Promise<ProgrammeVersion> =>
    invoke("update_programme_version", { id, version }),

  delete: (id: number): Promise<void> =>
    invoke("delete_programme_version", { id }),

  duplicate: (id: number, newName: string): Promise<ProgrammeVersion> =>
    invoke("duplicate_programme_version", { id, newName }),
};

export const programmeTasksApi = {
  list: (versionId: number): Promise<ProgrammeTask[]> =>
    invoke("list_programme_tasks", { versionId }),

  create: (task: NewProgrammeTask): Promise<ProgrammeTask> =>
    invoke("create_programme_task", { task }),

  update: (id: number, task: NewProgrammeTask): Promise<ProgrammeTask> =>
    invoke("update_programme_task", { id, task }),

  bulkUpdate: (updates: BulkTaskUpdate[]): Promise<void> =>
    invoke("bulk_update_programme_tasks", { updates }),

  delete: (id: number): Promise<void> =>
    invoke("delete_programme_task", { id }),
};

export const taskDependenciesApi = {
  add: (dep: NewTaskDependency): Promise<TaskDependency> =>
    invoke("add_task_dependency", { dep }),

  update: (id: number, lagDays: number, dependencyType: string): Promise<TaskDependency> =>
    invoke("update_task_dependency", { id, lagDays, dependencyType }),

  delete: (id: number): Promise<void> =>
    invoke("delete_task_dependency", { id }),
};
