import { useCallback, useEffect, useState } from "react";
import { programmeVersionsApi } from "../api";
import type { NewProgrammeVersion, ProgrammeVersion } from "../../types";

export function useProgrammeVersions(jobId: number) {
  const [versions, setVersions] = useState<ProgrammeVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchVersions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await programmeVersionsApi.list(jobId);
      setVersions(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    fetchVersions();
  }, [fetchVersions]);

  const createVersion = useCallback(
    async (version: NewProgrammeVersion) => {
      const created = await programmeVersionsApi.create(version);
      setVersions((prev) => [...prev, created]);
      return created;
    },
    []
  );

  const updateVersion = useCallback(
    async (id: number, version: NewProgrammeVersion) => {
      const updated = await programmeVersionsApi.update(id, version);
      setVersions((prev) => prev.map((v) => (v.id === id ? updated : v)));
      return updated;
    },
    []
  );

  const deleteVersion = useCallback(async (id: number) => {
    await programmeVersionsApi.delete(id);
    setVersions((prev) => prev.filter((v) => v.id !== id));
  }, []);

  const duplicateVersion = useCallback(async (id: number, newName: string) => {
    const duped = await programmeVersionsApi.duplicate(id, newName);
    setVersions((prev) => [...prev, duped]);
    return duped;
  }, []);

  return {
    versions,
    loading,
    error,
    createVersion,
    updateVersion,
    deleteVersion,
    duplicateVersion,
    refetch: fetchVersions,
  };
}
