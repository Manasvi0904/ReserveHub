import { useEffect, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardList,
  Clock,
  RefreshCw,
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
import * as adminAnalyticsService from '../services/adminAnalyticsService.js';
import * as adminUserService from '../services/adminUserService.js';
import * as bookingService from '../services/bookingService.js';
import { formatIstDate, formatIstTimeSlot } from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import { getCategoryLabel } from '../utils/resourceMeta.js';
import './Dashboard.css';
import './AdminPages.css';

const BOOKING_STATUS_ROWS = [
  { key: 'pending', label: 'Pending', tone: 'warning' },
  { key: 'approved', label: 'Approved', tone: 'success' },
  { key: 'completed', label: 'Completed', tone: 'info' },
  { key: 'rejected', label: 'Rejected', tone: 'error' },
  { key: 'cancelled', label: 'Cancelled', tone: 'neutral' },
];

function AdminDashboardPage() {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState(null);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [pendingBookings, setPendingBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [queueWarning, setQueueWarning] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let isMounted = true;

    const loadDashboard = async () => {
      const [analyticsResult, pendingUsersResult, pendingBookingsResult] = await Promise.allSettled(
        [
          adminAnalyticsService.getAdminAnalytics(),
          adminUserService.listManagedUsers({ approvalStatus: 'pending' }),
          bookingService.listAllBookings({ status: 'pending' }),
        ],
      );

      if (!isMounted) {
        return;
      }

      if (analyticsResult.status === 'rejected') {
        setAnalytics(null);
        setError(
          extractErrorMessage(analyticsResult.reason, 'Unable to load admin dashboard analytics.'),
        );
        setIsLoading(false);
        return;
      }

      setAnalytics(analyticsResult.value?.analytics || null);
      setError('');

      const queueErrors = [];
      if (pendingUsersResult.status === 'fulfilled') {
        setPendingUsers(
          Array.isArray(pendingUsersResult.value?.users) ? pendingUsersResult.value.users : [],
        );
      } else {
        setPendingUsers([]);
        queueErrors.push('pending user queues');
      }

      if (pendingBookingsResult.status === 'fulfilled') {
        setPendingBookings(
          Array.isArray(pendingBookingsResult.value?.bookings)
            ? pendingBookingsResult.value.bookings
            : [],
        );
      } else {
        setPendingBookings([]);
        queueErrors.push('pending booking queues');
      }

      setQueueWarning(queueErrors.length > 0 ? `Unable to load ${queueErrors.join(' and ')}.` : '');
      setIsLoading(false);
    };

    loadDashboard();
    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  const handleRetry = () => {
    setIsLoading(true);
    setError('');
    setQueueWarning('');
    setRefreshKey((prev) => prev + 1);
  };

  const resourceStats = analytics?.resources || { total: 0, active: 0, inactive: 0 };
  const bookingStats = analytics?.bookings || {
    total: 0,
    byStatus: { pending: 0, approved: 0, rejected: 0, cancelled: 0, completed: 0 },
  };
  const userStats = analytics?.users || { total: 0, pending: 0, approved: 0, rejected: 0 };
  const topResources = Array.isArray(analytics?.topResources) ? analytics.topResources : [];
  const totalPendingApprovals = (bookingStats.byStatus?.pending || 0) + (userStats.pending || 0);
  const maxApprovedBookings = topResources.reduce(
    (max, item) => Math.max(max, item.approvedBookings || 0),
    0,
  );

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
          <AlertBanner
            variant="error"
            message={
              <div className="admin-inline-alert-content">
                <span>{error}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRetry}
                  disabled={isLoading}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            }
          />
        </div>
      )}

      {queueWarning && (
        <div className="dashboard-section">
          <AlertBanner
            variant="warning"
            message={
              <div className="admin-inline-alert-content">
                <span>{queueWarning}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRetry}
                  disabled={isLoading}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            }
            onClose={() => setQueueWarning('')}
          />
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner label="Loading administrator analytics..." />
      ) : !analytics ? (
        <section className="card section-card">
          <EmptyState
            icon={BarChart3}
            title="Analytics Unavailable"
            description="We could not retrieve administrator analytics from the server."
            action={
              <button type="button" className="btn btn-primary" onClick={handleRetry}>
                <RefreshCw size={16} aria-hidden="true" />
                <span>Retry</span>
              </button>
            }
          />
        </section>
      ) : (
        <>
          <section className="stats-grid" aria-label="Administrator summary metrics">
            <StatCard
              label="Registered Users (Non-Admin)"
              value={userStats.total}
              meta={`${userStats.approved} approved · ${userStats.rejected} rejected`}
              icon={Users}
              tone="blue"
            />
            <StatCard
              label="Pending Approvals"
              value={totalPendingApprovals}
              meta={`${bookingStats.byStatus.pending} booking · ${userStats.pending} user approvals`}
              icon={Clock}
              tone="amber"
              highlighted={totalPendingApprovals > 0}
            />
            <StatCard
              label="Resources"
              value={resourceStats.total}
              meta={`${resourceStats.active} active · ${resourceStats.inactive} inactive`}
              icon={Building2}
              tone="green"
            />
            <StatCard
              label="Total Bookings"
              value={bookingStats.total}
              meta="Across all 5 booking statuses"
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

          <div className="admin-two-col dashboard-section">
            <section className="card section-card" aria-label="Booking status distribution">
              <div className="section-card-header">
                <div>
                  <h2 className="section-card-title">Booking Status Distribution</h2>
                  <p className="section-card-subtitle">All five booking workflow statuses</p>
                </div>
              </div>

              {bookingStats.total === 0 && (
                <div className="analytics-empty-note">
                  No bookings recorded yet. All five status counts are currently zero.
                </div>
              )}

              <div className="analytics-status-list">
                {BOOKING_STATUS_ROWS.map((item) => {
                  const count = bookingStats.byStatus?.[item.key] || 0;
                  const percentage =
                    bookingStats.total > 0 ? Math.round((count / bookingStats.total) * 100) : 0;

                  return (
                    <div key={item.key} className="analytics-bar-row">
                      <div className="analytics-bar-meta">
                        <span className="analytics-bar-label-group">
                          <span
                            className={`analytics-status-dot dot-${item.tone}`}
                            aria-hidden="true"
                          />
                          <span className="analytics-bar-label">{item.label}</span>
                        </span>
                        <span className="analytics-bar-count">
                          {count} ({percentage}%)
                        </span>
                      </div>
                      <div
                        className="analytics-bar-track"
                        role="progressbar"
                        aria-label={`${item.label} bookings`}
                        aria-valuenow={count}
                        aria-valuemin={0}
                        aria-valuemax={Math.max(bookingStats.total, 1)}
                      >
                        <div
                          className={`analytics-bar-fill bar-fill-${item.tone}`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card section-card" aria-label="Top booked resources">
              <div className="section-card-header">
                <div>
                  <h2 className="section-card-title">Top 5 Most Booked Resources</h2>
                  <p className="section-card-subtitle">
                    Ranked by approved booking requests, not booked hours.
                  </p>
                </div>
              </div>

              {topResources.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No Approved Bookings Yet"
                  description="Resource popularity rankings based on approved booking requests will appear once reservations are approved."
                />
              ) : (
                <div className="top-resources-list">
                  {topResources.map((item, index) => {
                    const count = item.approvedBookings || 0;
                    const widthPercent =
                      maxApprovedBookings > 0
                        ? Math.round((count / maxApprovedBookings) * 100)
                        : 0;

                    return (
                      <div key={item.resourceId} className="analytics-bar-row">
                        <div className="analytics-bar-meta">
                          <span className="analytics-bar-label-group">
                            <span className="rank-badge">#{index + 1}</span>
                            <span className="analytics-bar-label">
                              {item.name}
                              {!item.isActive ? ' (Inactive)' : ''}
                            </span>
                            <span className="analytics-bar-sublabel">
                              · {getCategoryLabel(item.category)}
                            </span>
                          </span>
                          <span className="analytics-bar-count">
                            {count} {count === 1 ? 'approved request' : 'approved requests'}
                          </span>
                        </div>
                        <div
                          className="analytics-bar-track analytics-bar-track-primary"
                          role="progressbar"
                          aria-label={`${item.name} approved requests`}
                          aria-valuenow={count}
                          aria-valuemin={0}
                          aria-valuemax={Math.max(maxApprovedBookings, 1)}
                        >
                          <div
                            className="analytics-bar-fill bar-fill-primary"
                            style={{ width: `${widthPercent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="admin-two-col">
            <section className="card section-card">
              <div className="section-card-header">
                <h2 className="section-card-title">Pending User Approvals</h2>
                <Link to="/admin/users" className="text-link-primary">
                  View all ({userStats.pending})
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
                  View all ({bookingStats.byStatus.pending})
                </Link>
              </div>

              {pendingBookings.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="No Pending Bookings"
                  description="There are no booking requests awaiting administrator review."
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
