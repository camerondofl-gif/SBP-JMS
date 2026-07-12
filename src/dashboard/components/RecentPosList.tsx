import { useNavigate } from 'react-router-dom';
import type { RecentPurchaseOrder } from '@/types';

interface RecentPosListProps {
  pos: RecentPurchaseOrder[];
}

function getStatusBadgeClass(status: string): string {
  return `badge badge-${status}`;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export default function RecentPosList({ pos }: RecentPosListProps) {
  const navigate = useNavigate();

  return (
    <div className="dashboard-card">
      <div className="dashboard-card-header">
        <h3 className="dashboard-card-title">Recent Purchase Orders</h3>
      </div>
      <div className="dashboard-card-body">
        {pos.length === 0 ? (
          <div className="dashboard-empty">No purchase orders</div>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>PO #</th>
                  <th>Job</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pos.map((po) => (
                  <tr
                    key={po.id}
                    className="clickable"
                    onClick={() =>
                      navigate(`/jobs/${po.jobId}/purchase-orders/${po.id}`)
                    }
                  >
                    <td>
                      <strong>{po.poNumber}</strong>
                    </td>
                    <td>
                      <span style={{ fontSize: '13px' }}>
                        {po.supplierName || '—'}
                      </span>
                    </td>
                    <td>{formatCurrency(po.totalAmount)}</td>
                    <td>
                      <span className={getStatusBadgeClass(po.status)}>
                        {po.status.replace(/_/g, ' ')}
                      </span>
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
