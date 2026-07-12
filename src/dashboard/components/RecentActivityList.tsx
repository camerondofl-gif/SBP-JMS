import { useNavigate } from 'react-router-dom';
import type { Job } from '@/types';

interface RecentActivityListProps {
  jobs: Job[];
}

function getRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function getStatusBadgeClass(status: string): string {
  return `badge badge-${status}`;
}

export default function RecentActivityList({ jobs }: RecentActivityListProps) {
  const navigate = useNavigate();

  return (
    <div className="dashboard-card">
      <div className="dashboard-card-header">
        <h3 className="dashboard-card-title">Recent Activity</h3>
      </div>
      <div className="dashboard-card-body">
        {jobs.length === 0 ? (
          <div className="dashboard-empty">No jobs yet</div>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Job Name</th>
                  <th>Client</th>
                  <th>Status</th>
                  <th>Last Updated</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr
                    key={job.id}
                    className="clickable"
                    onClick={() => navigate(`/jobs/${job.id}/budget`)}
                  >
                    <td>
                      <strong>{job.name}</strong>
                      <br />
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {job.jobNumber}
                      </span>
                    </td>
                    <td>{job.clientName}</td>
                    <td>
                      <span className={getStatusBadgeClass(job.status)}>
                        {job.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td>
                      <span className="relative-time">{getRelativeTime(job.updatedAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
