import { useState, useEffect, useCallback } from 'react';
import { jobsApi } from '../api';
import type { Job, NewJob } from '@/types';

export function useJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchJobs = useCallback(async () => {
    try {
      setLoading(true);
      const data = await jobsApi.list();
      setJobs(data);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchJobs();
  }, [fetchJobs]);

  const createJob = async (job: NewJob) => {
    await jobsApi.create(job);
    await fetchJobs();
  };

  const updateJob = async (id: number, job: NewJob) => {
    await jobsApi.update(id, job);
    await fetchJobs();
  };

  const deleteJob = async (id: number) => {
    await jobsApi.delete(id);
    await fetchJobs();
  };

  return { jobs, loading, error, createJob, updateJob, deleteJob, refetch: fetchJobs };
}
