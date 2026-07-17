import { useState, useEffect, useCallback } from "react";
import { subcontractorSwmsApi } from "../api";
import type { NewSubcontractorSwms, SubcontractorSwms } from "@/types";

export function useSubcontractorSwms(jobId: number) {
  const [subSwms, setSubSwms] = useState<SubcontractorSwms[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSubSwms = useCallback(async () => {
    try {
      setLoading(true);
      const data = await subcontractorSwmsApi.listByJob(jobId);
      setSubSwms(data);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void fetchSubSwms();
  }, [fetchSubSwms]);

  const createSubSwms = async (sub: NewSubcontractorSwms) => {
    const created = await subcontractorSwmsApi.create(sub);
    await fetchSubSwms();
    return created;
  };

  const deleteSubSwms = async (id: number) => {
    await subcontractorSwmsApi.delete(id);
    await fetchSubSwms();
  };

  /** Open a pre-filled request email in the default mail app. */
  const requestByEmail = async (id: number) => {
    await subcontractorSwmsApi.requestByEmail(id);
    await fetchSubSwms();
  };

  /** Open ONE pre-filled email addressed to all given subcontractors. Returns
   * the names of any subcontractors skipped for having no email on file. */
  const bulkRequestByEmail = async (subIds: number[], followUp: boolean) => {
    const result = await subcontractorSwmsApi.bulkRequestByEmail(subIds, followUp);
    await fetchSubSwms();
    return result;
  };

  /** Pick a file and store it in the job's Dropbox SWMS folder. */
  const storeFile = async (id: number) => {
    const path = await subcontractorSwmsApi.pickAndStoreFile(id);
    if (path !== null) {
      await fetchSubSwms();
    }
    return path;
  };

  return {
    subSwms,
    loading,
    error,
    createSubSwms,
    deleteSubSwms,
    requestByEmail,
    bulkRequestByEmail,
    storeFile,
    refetch: fetchSubSwms,
  };
}
