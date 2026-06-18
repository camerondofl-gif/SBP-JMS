import { invoke } from "@tauri-apps/api/core";
import type { Document, NewDocument } from "@/types";

export const documentsApi = {
  listByJob: (jobId: number): Promise<Document[]> => invoke("list_documents", { jobId }),
  get: (id: number): Promise<Document> => invoke("get_document", { id }),
  create: (document: NewDocument): Promise<Document> => invoke("create_document", { document }),
  update: (id: number, document: Partial<NewDocument>): Promise<Document> =>
    invoke("update_document", { id, document }),
  delete: (id: number): Promise<void> => invoke("delete_document", { id }),
};
