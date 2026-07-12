import { useNavigate } from 'react-router-dom';
import { useRecentlyVisited } from '../hooks/useRecentlyVisited';

function getRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export default function RecentlyVisitedList() {
  const navigate = useNavigate();
  const { items } = useRecentlyVisited();

  return (
    <div className="dashboard-card">
      <div className="dashboard-card-header">
        <h3 className="dashboard-card-title">Recently Visited</h3>
      </div>
      <div className="dashboard-card-body">
        {items.length === 0 ? (
          <div className="dashboard-empty">No recent items</div>
        ) : (
          <div className="dashboard-list">
            {items.map((item) => (
              <div
                key={`${item.type}-${item.id}`}
                className="dashboard-item"
                onClick={() => navigate(item.path)}
              >
                <div className="dashboard-item-content">
                  <p className="dashboard-item-title">
                    {item.type === 'po' ? '📋' : '📁'} {item.label}
                  </p>
                  <p className="dashboard-item-meta">
                    {getRelativeTime(item.visitedAt)}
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
