import { NavLink, useMatch } from 'react-router-dom';

function DashboardIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
    </svg>
  );
}

function BriefcaseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
    </svg>
  );
}

function POIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="16" y2="17" />
    </svg>
  );
}

function BudgetIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <line x1="12" y1="1" x2="12" y2="23" />
      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function ProgrammeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <line x1="3" y1="6" x2="10" y2="6" />
      <line x1="3" y1="12" x2="16" y2="12" />
      <line x1="3" y1="18" x2="13" y2="18" />
      <rect x="10" y="4" width="8" height="4" rx="1" />
      <rect x="16" y="10" width="5" height="4" rx="1" />
      <rect x="13" y="16" width="7" height="4" rx="1" />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const jobMatch = useMatch('/jobs/:id/*');
  const jobId = jobMatch?.params?.id;

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <h1>
            SBP <span>JMS</span>
          </h1>
        </div>
        <nav className="sidebar-nav">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <DashboardIcon /> Dashboard
          </NavLink>
          <NavLink
            to="/jobs"
            end
            className={({ isActive }) => `nav-item${isActive || !!jobId ? ' active' : ''}`}
          >
            <BriefcaseIcon /> Jobs
          </NavLink>
          {jobId && (
            <>
              <div className="nav-section">This Job</div>
              <NavLink
                to={`/jobs/${jobId}/budget`}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                style={{ paddingLeft: 32 }}
              >
                <BudgetIcon /> Budget
              </NavLink>
              <NavLink
                to={`/jobs/${jobId}/purchase-orders`}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                style={{ paddingLeft: 32 }}
              >
                <POIcon /> Purchase Orders
              </NavLink>
              <NavLink
                to={`/jobs/${jobId}/programme`}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                style={{ paddingLeft: 32 }}
              >
                <ProgrammeIcon /> Programme
              </NavLink>
            </>
          )}
          <NavLink
            to="/suppliers"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <UsersIcon /> Suppliers
          </NavLink>
        </nav>
      </aside>
      <main className="main-content">{children}</main>
    </div>
  );
}
