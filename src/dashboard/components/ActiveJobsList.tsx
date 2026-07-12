import { useNavigate } from 'react-router-dom';
import type { Job } from '@/types';

interface ActiveJobsListProps {
  jobs: Job[];
}

export default function ActiveJobsList({ jobs }: ActiveJobsListProps) {
  const navigate = useNavigate();

  return (
    <div className="dashboard-card">
      <div className="dashboard-card-header">
        <h3 className="dashboard-card-title">Active Jobs</h3>
      </div>
      <div className="dashboard-card-body">
        {jobs.length === 0 ? (
          <div className="dashboard-empty">No active jobs</div>
        ) : (
          <div className="dashboard-list">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="dashboard-item"
                onClick={() => navigate(`/jobs/${job.id}/budget`)}
              >
                <div className="dashboard-item-content">
                  <p className="dashboard-item-title">{job.name}</p>
                  <p className="dashboard-item-meta">
                    {job.jobNumber} • {job.clientName}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
