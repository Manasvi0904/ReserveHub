import { useEffect, useState } from 'react';
import {
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatCard from '../components/common/StatCard.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { formatRoleLabel } from '../context/authContext.js';
import { useAuth } from '../hooks/useAuth.js';
import * as bookingService from '../services/bookingService.js';
import { formatIstDate, formatIstTimeSlot } from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './Dashboard.css';

function UserDashboardPage() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    const fetchDashboard = async () => {
      try {
        const data = await bookingService.listMyBookings();
        if (isMounted) {
          setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
          setError('');
        }
      } catch (err) {
        if (isMounted) {
          setError(extractErrorMessage(err, 'Unable to load dashboard summary.'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchDashboard();
    return () => {
      isMounted = false;
    };
  }, []);

  const totalCount = bookings.length;
  const approvedCount = bookings.filter((b) => b.status === 'approved').length;
  const pendingCount = bookings.filter((b) => b.status === 'pending').length;
  const rejectedCount = bookings.filter((b) => b.status === 'rejected').length;
  const recentBookings = bookings.slice(0, 5);

  const affiliationText = user?.clubName
    ? `${user.clubName} (${user.department})`
    : user?.department || formatRoleLabel(user?.role);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            Welcome back, <strong>{user?.name}</strong> — {affiliationText}
          </p>
        </div>
      </header>

      {error && (
        <div className="dashboard-section">
          <AlertBanner variant="error" message={error} onClose={() => setError('')} />
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner label="Loading your dashboard..." />
      ) : (
        <>
          <section className="stats-grid" aria-label="Booking summary">
            <StatCard label="Total Bookings" value={totalCount} icon={CalendarDays} tone="blue" />
            <StatCard
              label="Approved Bookings"
              value={approvedCount}
              icon={CheckCircle2}
              tone="green"
            />
            <StatCard label="Pending Bookings" value={pendingCount} icon={Clock} tone="amber" />
            <StatCard label="Rejected Bookings" value={rejectedCount} icon={XCircle} tone="red" />
          </section>

          <section className="card section-card dashboard-section">
            <div className="section-card-header">
              <h2 className="section-card-title">Quick Actions</h2>
            </div>
            <div className="quick-actions-row">
              <Link to="/resources" className="btn btn-primary">
                <Building2 size={17} aria-hidden="true" />
                <span>Browse Resources</span>
              </Link>
              <Link to="/my-bookings" className="btn btn-outline">
                <CalendarCheck size={17} aria-hidden="true" />
                <span>My Bookings</span>
              </Link>
            </div>
          </section>

          <section className="card section-card">
            <div className="section-card-header">
              <h2 className="section-card-title">Recent Bookings</h2>
              {bookings.length > 0 && (
                <Link to="/my-bookings" className="text-link-primary">
                  View all bookings
                </Link>
              )}
            </div>

            {recentBookings.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No Bookings Yet"
                description="Browse active campus spaces and request your first one-hour time slot."
                action={
                  <Link to="/resources" className="btn btn-primary">
                    Browse Resources
                  </Link>
                }
              />
            ) : (
              <div className="table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Resource</th>
                      <th>Date (IST)</th>
                      <th>Time Slot</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentBookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>
                          <strong>{booking.resource?.name || 'Campus Resource'}</strong>
                        </td>
                        <td>{formatIstDate(booking.startTime)}</td>
                        <td>{formatIstTimeSlot(booking.startTime, booking.endTime)}</td>
                        <td>
                          <StatusBadge status={booking.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default UserDashboardPage;
