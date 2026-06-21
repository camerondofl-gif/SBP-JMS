import { Link } from 'react-router-dom';
import type { Job } from '@/types';

export function JobContextBanner({ job }: { job: Job }) {
  return (
    <div className="job-context-banner">
      <Link to="/jobs">Jobs</Link>
      <span className="sep">›</span>
      <span style={{ fontWeight: 600, color: '#0f172a' }}>
        {job.jobNumber} — {job.name}
      </span>
    </div>
  );
}
