import { useNavigate } from 'react-router-dom';
import type { DashboardTask } from '@/types';

interface TodaysTasksListProps {
  tasks: DashboardTask[];
}

export default function TodaysTasksList({ tasks }: TodaysTasksListProps) {
  const navigate = useNavigate();

  return (
    <div className="dashboard-card">
      <div className="dashboard-card-header">
        <h3 className="dashboard-card-title">Today's Tasks</h3>
      </div>
      <div className="dashboard-card-body">
        {tasks.length === 0 ? (
          <div className="dashboard-empty">No tasks scheduled for today</div>
        ) : (
          <div className="dashboard-list">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="dashboard-item"
                onClick={() =>
                  navigate(`/jobs/${task.jobId}/programme`)
                }
                style={{
                  borderLeft: `4px solid ${task.barColor || '#e2e8f0'}`,
                  paddingLeft: '8px',
                }}
              >
                <div className="dashboard-item-content">
                  <p className="dashboard-item-title">{task.name}</p>
                  <p className="dashboard-item-meta">
                    {task.jobName} • {task.versionName}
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
