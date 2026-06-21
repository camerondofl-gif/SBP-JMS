import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './shared/components/AppShell';
import { JobsPage } from './jobs/components/JobsPage';
import { BudgetPage } from './budgets/components/BudgetPage';
import { POListPage } from './purchase-orders/components/POListPage';
import { PODetailPage } from './purchase-orders/components/PODetailPage';
import { SuppliersPage } from './suppliers/components/SuppliersPage';

function Dashboard() {
  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
      </div>
      <div className="page-body">
        <p style={{ color: '#64748b' }}>Dashboard coming soon.</p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/jobs/:id" element={<Navigate to="budget" replace />} />
          <Route path="/jobs/:id/budget" element={<BudgetPage />} />
          <Route path="/jobs/:id/purchase-orders" element={<POListPage />} />
          <Route path="/jobs/:id/purchase-orders/:poId" element={<PODetailPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}
