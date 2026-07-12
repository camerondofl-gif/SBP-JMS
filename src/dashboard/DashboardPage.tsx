import { useEffect, useState } from 'react';
import { dashboardApi } from './api';
import type { DashboardKpis, DashboardTask, RecentPurchaseOrder, Job } from '@/types';
import { jobsApi } from '@/jobs/api';
import KpiStrip from './components/KpiStrip';
import ActiveJobsList from './components/ActiveJobsList';
import RecentActivityList from './components/RecentActivityList';
import RecentPosList from './components/RecentPosList';
import TodaysTasksList from './components/TodaysTasksList';
import RecentlyVisitedList from './components/RecentlyVisitedList';
import './dashboard.css';

export default function DashboardPage() {
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);
  const [allJobs, setAllJobs] = useState<Job[]>([]);
  const [recentPos, setRecentPos] = useState<RecentPurchaseOrder[]>([]);
  const [todaysTasks, setTodaysTasks] = useState<DashboardTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        setError(null);
        const today = new Date().toISOString().split('T')[0];

        // Load each dataset independently so one failure doesn't block others
        const [kpisResult, jobsResult, posResult, tasksResult] = await Promise.allSettled([
          dashboardApi.getKpis(),
          jobsApi.list(),
          dashboardApi.listRecentPos(8),
          dashboardApi.listTasksForDate(today),
        ]);

        if (kpisResult.status === 'fulfilled') setKpis(kpisResult.value);
        if (jobsResult.status === 'fulfilled') setAllJobs(jobsResult.value);
        if (posResult.status === 'fulfilled') setRecentPos(posResult.value);
        if (tasksResult.status === 'fulfilled') setTodaysTasks(tasksResult.value);

        // Set error only if all failed
        const allFailed = [kpisResult, jobsResult, posResult, tasksResult].every(
          r => r.status === 'rejected'
        );
        if (allFailed) {
          setError('Failed to load dashboard data');
        }
      } catch (err) {
        setError(String(err));
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  if (loading) {
    return (
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
      </div>
    );
  }

  const activeJobs = allJobs.filter((job) => job.status === 'active');
  const recentJobs = allJobs.slice(0, 5);

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
      </div>
      <div className="page-body">
        {error && (
          <div
            style={{
              background: '#fef2f2',
              color: '#991b1b',
              padding: '12px 16px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '13px',
            }}
          >
            Error loading dashboard: {error}
          </div>
        )}

        {kpis && <KpiStrip kpis={kpis} />}

        <div className="dashboard-grid">
          <div className="dashboard-col-wide">
            <ActiveJobsList jobs={activeJobs} />
          </div>
          <div className="dashboard-col-narrow">
            <RecentlyVisitedList />
          </div>

          <div className="dashboard-col-wide">
            <RecentPosList pos={recentPos} />
          </div>
          <div className="dashboard-col-narrow">
            <TodaysTasksList tasks={todaysTasks} />
          </div>

          <div className="dashboard-col-full">
            <RecentActivityList jobs={recentJobs} />
          </div>
        </div>
      </div>
    </>
  );
}
