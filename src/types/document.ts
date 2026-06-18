export interface Document {
  id: number;
  jobId: number;
  type: DocumentType;
  referenceNumber: string;
  title: string;
  status: DocumentStatus;
  filePath: string | null;
  issuedDate: string | null;
  dueDate: string | null;
  resolvedDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DocumentType = "rfi" | "drawing" | "specification" | "contract" | "variation" | "other";
export type DocumentStatus = "open" | "in_review" | "closed" | "void";

export type NewDocument = Omit<Document, "id" | "createdAt" | "updatedAt">;
