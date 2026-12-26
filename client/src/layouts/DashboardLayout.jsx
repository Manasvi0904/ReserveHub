import { useState } from 'react';
import { CalendarDays, Menu } from 'lucide-react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import NotificationBell from '../components/layout/NotificationBell.jsx';
import Sidebar from '../components/layout/Sidebar.jsx';
import { useAuth } from '../hooks/useAuth.js';
import './DashboardLayout.css';

function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = () => {
    setSidebarOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="dashboard-shell">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <Sidebar
        user={user}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onLogout={handleLogout}
      />

      <main className="dashboard-main">
        <header className="dashboard-top-bar">
          <Link to="/" className="brand-link dashboard-mobile-brand">
            <span className="brand-icon-box" aria-hidden="true">
              <CalendarDays size={18} />
            </span>
            <span>ReserveHub</span>
          </Link>

          <div className="dashboard-top-actions">
            {user?.id && <NotificationBell key={user.id} userId={user.id} />}
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="dashboard-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export default DashboardLayout;
