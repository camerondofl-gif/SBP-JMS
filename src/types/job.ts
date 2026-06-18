// Type definitions for the Job domain entity.
// Schema lives in database/schema/; keep these in sync when columns change.

export interface Job {
  id: number;
  jobNumber: string;
  name: string;
  clientName: string;
  address: string;
  status: JobStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export type JobStatus = "planning" | "active" | "on_hold" | "complete" | "cancelled";

export type NewJob = Omit<Job, "id" | "createdAt" | "updatedAt">;
