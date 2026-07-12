import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './shared/components/AppShell';
import { ErrorBoundary } from './shared/components/ErrorBoundary';
import DashboardPage from './dashboard/DashboardPage';
import { JobsPage } from './jobs/components/JobsPage';
import { BudgetPage } from './budgets/components/BudgetPage';
import { POListPage } from './purchase-orders/components/POListPage';
import { PODetailPage } from './purchase-orders/components/PODetailPage';
import { SuppliersPage } from './suppliers/components/SuppliersPage';
import { ProgrammePage } from './programme/components/ProgrammePage';

export default function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <ErrorBoundary>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/jobs/:id" element={<Navigate to="budget" replace />} />
          <Route path="/jobs/:id/budget" element={<BudgetPage />} />
          <Route path="/jobs/:id/purchase-orders" element={<POListPage />} />
          <Route path="/jobs/:id/purchase-orders/:poId" element={<PODetailPage />} />
          <Route path="/jobs/:id/programme" element={<ProgrammePage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
        </Routes>
        </ErrorBoundary>
      </AppShell>
    </BrowserRouter>
  );
}
