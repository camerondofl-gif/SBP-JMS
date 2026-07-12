export interface ProgrammeVersion {
  id: number;
  jobId: number;
  name: string;
  description: string | null;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type NewProgrammeVersion = Omit<ProgrammeVersion, "id" | "createdAt" | "updatedAt">;

export type DependencyType = "FS" | "SS" | "FF" | "SF";

export interface TaskDependency {
  id: number;
  taskId: number;
  dependsOnId: number;
  lagDays: number;
  dependencyType: DependencyType;
}

export type NewTaskDependency = Omit<TaskDependency, "id">;

export interface ProgrammeTask {
  id: number;
  versionId: number;
  name: string;
  taskType: "task" | "heading";
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  barColor: string | null;
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
  supplierId: number | null;
  parentId: number | null;
  displayOrder: number;
  collapsed: boolean;
  dependencies: TaskDependency[];
  createdAt: string;
  updatedAt: string;
}

export type NewProgrammeTask = Omit<
  ProgrammeTask,
  "id" | "createdAt" | "updatedAt" | "dependencies"
>;

export interface BulkTaskUpdate {
  id: number;
  task: NewProgrammeTask;
}
