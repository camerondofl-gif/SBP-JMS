import type { DashboardKpis } from '@/types';

interface KpiStripProps {
  kpis: DashboardKpis;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export default function KpiStrip({ kpis }: KpiStripProps) {
  return (
    <div className="kpi-grid">
      <div className="stat-card">
        <div className="stat-card-label">Active Jobs</div>
        <div className="stat-card-value">{kpis.activeJobsCount}</div>
      </div>
      <div className="stat-card">
        <div className="stat-card-label">Open POs</div>
        <div className="stat-card-value">{kpis.openPosCount}</div>
      </div>
      <div className="stat-card">
        <div className="stat-card-label">PO Spend (This Month)</div>
        <div className="stat-card-value">{formatCurrency(kpis.posValueThisMonth)}</div>
      </div>
    </div>
  );
}
