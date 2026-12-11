import { useEffect, useState } from 'react';
import {
  Building2,
  CalendarDays,
  ClipboardList,
  Clock,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatCard from '../components/common/StatCard.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { formatRoleLabel } from '../context/authContext.js';
import { useAuth } from '../hooks/useAuth.js';
import * as adminUserService from '../services/adminUserService.js';
import * as bookingService from '../services/bookingService.js';
import * as resourceService from '../services/resourceService.js';
import { formatIstDate, formatIstTimeSlot } from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './Dashboard.css';
import './AdminPages.css';

function AdminDashboardPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [resources, setResources] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    const loadDashboard = async () => {
      try {
        const [usersData, resourcesData, bookingsData] = await Promise.all([
          adminUserService.listManagedUsers(),
          resourceService.listResources(),
          bookingService.listAllBookings(),
        ]);

        if (isMounted) {
          setUsers(Array.isArray(usersData?.users) ? usersData.users : []);
          setResources(Array.isArray(resourcesData?.resources) ? resourcesData.resources : []);
          setBookings(Array.isArray(bookingsData?.bookings) ? bookingsData.bookings : []);
          setError('');
        }
      } catch (err) {
        if (isMounted) {
          setError(extractErrorMessage(err, 'Unable to load admin dashboard statistics.'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadDashboard();
    return () => {
      isMounted = false;
    };
  }, []);

  const pendingUsers = users.filter((u) => u.approvalStatus === 'pending');
  const pendingBookings = bookings.filter((b) => b.status === 'pending');
  const totalPendingApprovals = pendingUsers.length + pendingBookings.length;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Admin Dashboard</h1>
          <p className="page-subtitle">
            Welcome back, <strong>{user?.name}</strong> — Campus Resource &amp; Approval Overview
          </p>
        </div>
      </header>

      {error && (
        <div className="dashboard-section">
          <AlertBanner variant="error" message={error} onClose={() => setError('')} />
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner label="Loading administrator metrics..." />
      ) : (
        <>
          <section className="stats-grid" aria-label="Administrator summary metrics">
            <StatCard
              label="Total Users (Faculty & Clubs)"
              value={users.length}
              icon={Users}
              tone="blue"
            />
            <StatCard
              label="Pending Approvals"
              value={totalPendingApprovals}
              icon={Clock}
              tone="amber"
            />
            <StatCard
              label="Resources"
              value={resources.length}
              icon={Building2}
              tone="green"
            />
            <StatCard
              label="Total Bookings"
              value={bookings.length}
              icon={CalendarDays}
              tone="purple"
            />
          </section>

          <section className="card section-card dashboard-section">
            <div className="section-card-header">
              <h2 className="section-card-title">Quick Actions</h2>
            </div>
            <div className="quick-actions-row">
              <Link to="/admin/users" className="btn btn-primary">
                <Users size={17} aria-hidden="true" />
                <span>Review Users</span>
              </Link>
              <Link to="/admin/resources" className="btn btn-outline">
                <Building2 size={17} aria-hidden="true" />
                <span>Manage Resources</span>
              </Link>
              <Link to="/admin/bookings" className="btn btn-outline">
                <ClipboardList size={17} aria-hidden="true" />
                <span>Review Bookings</span>
              </Link>
            </div>
          </section>

          <div className="admin-two-col">
            <section className="card section-card">
              <div className="section-card-header">
                <h2 className="section-card-title">Pending User Approvals</h2>
                <Link to="/admin/users" className="text-link-primary">
                  View all ({pendingUsers.length})
                </Link>
              </div>

              {pendingUsers.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No Pending Users"
                  description="All faculty and club head registrations have been reviewed."
                />
              ) : (
                <div>
                  {pendingUsers.slice(0, 5).map((item) => (
                    <div key={item.id} className="admin-list-item">
                      <div>
                        <div className="admin-list-primary">{item.name}</div>
                        <div className="admin-list-sub">
                          {formatRoleLabel(item.role)} · {item.department}
                          {item.clubName ? ` · ${item.clubName}` : ''}
                        </div>
                      </div>
                      <StatusBadge status={item.approvalStatus} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card section-card">
              <div className="section-card-header">
                <h2 className="section-card-title">Pending Booking Requests</h2>
                <Link to="/admin/bookings" className="text-link-primary">
                  View all ({pendingBookings.length})
                </Link>
              </div>

              {pendingBookings.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="No Pending Bookings"
                  description="There are no awaiting one-hour slot booking requests."
                />
              ) : (
                <div>
                  {pendingBookings.slice(0, 5).map((item) => (
                    <div key={item.id} className="admin-list-item">
                      <div>
                        <div className="admin-list-primary">
                          {item.resource?.name || 'Campus Resource'}
                        </div>
                        <div className="admin-list-sub">
                          {item.user?.name || 'Requester'} · {formatIstDate(item.startTime)} ·{' '}
                          {formatIstTimeSlot(item.startTime, item.endTime)}
                        </div>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default AdminDashboardPage;
