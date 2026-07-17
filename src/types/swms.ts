// SWMS (Safe Work Method Statement) types — mirror src-tauri/src/models/swms.rs

export type SwmsStatus = "draft" | "finalised";
export type SubcontractorSwmsStatus =
  | "requested"
  | "received"
  | "under_review"
  | "approved"
  | "rejected";
export type SwmsReviewResult = "pass" | "fail" | "na";

export interface SwmsTask {
  id: number;
  name: string;
  description: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type NewSwmsTask = Omit<SwmsTask, "id" | "createdAt" | "updatedAt" | "sortOrder"> & {
  sortOrder?: number | null;
};

export interface SwmsTaskItem {
  id: number;
  taskId: number;
  hazard: string;
  controlMeasure: string;
  /** Risk level/score BEFORE controls are applied (e.g. "high" / "8"). */
  initialRiskLevel: string | null;
  initialRiskScore: string | null;
  /** Risk level/score AFTER controls are applied (residual risk). */
  riskLevel: string | null;
  residualRiskScore: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type NewSwmsTaskItem = Omit<
  SwmsTaskItem,
  "id" | "createdAt" | "updatedAt" | "sortOrder"
> & { sortOrder?: number | null };

export interface SwmsTaskWithItems extends SwmsTask {
  items: SwmsTaskItem[];
}

export interface Swms {
  id: number;
  jobId: number;
  title: string;
  activityDescription: string | null;
  preparedBy: string | null;
  swmsDate: string | null;
  contactName: string | null;
  contactPosition: string | null;
  contactPhone: string | null;
  status: SwmsStatus;
  pdfPath: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewSwms = Omit<Swms, "id" | "pdfPath" | "createdAt" | "updatedAt">;

export interface SubcontractorSwms {
  id: number;
  jobId: number;
  supplierId: number | null;
  supplierName: string | null; // joined from suppliers for display
  subcontractorName: string | null;
  status: SubcontractorSwmsStatus;
  requestedDate: string | null;
  receivedDate: string | null;
  filePath: string | null;
  reviewOutcome: string | null;
  reviewedBy: string | null;
  reviewDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewSubcontractorSwms = Omit<
  SubcontractorSwms,
  | "id"
  | "supplierName"
  | "filePath"
  | "reviewOutcome"
  | "reviewedBy"
  | "reviewDate"
  | "createdAt"
  | "updatedAt"
>;

export interface SwmsChecklistItem {
  id: number;
  text: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type NewSwmsChecklistItem = Omit<
  SwmsChecklistItem,
  "id" | "createdAt" | "updatedAt" | "sortOrder" | "active"
> & { sortOrder?: number | null; active?: boolean | null };

export interface SwmsReviewItem {
  id: number;
  subcontractorSwmsId: number;
  itemText: string;
  result: SwmsReviewResult;
  notes: string | null;
  createdAt: string;
}

export interface NewSwmsReviewItem {
  itemText: string;
  result: SwmsReviewResult;
  notes: string | null;
}

export interface AppSetting {
  key: string;
  value: string;
  updatedAt: string;
}

export interface BulkSwmsEmailResult {
  skipped: string[];
}
