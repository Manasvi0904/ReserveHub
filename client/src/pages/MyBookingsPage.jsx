import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import * as bookingService from '../services/bookingService.js';
import {
  formatIstDate,
  formatIstTimeSlot,
  isBookingCancellable,
} from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './TablePages.css';

const STATUS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'completed', label: 'Completed' },
];

function MyBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [bookingToCancel, setBookingToCancel] = useState(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const refreshBookings = useCallback(async (statusFilter, { preserveError = false } = {}) => {
    try {
      const data = await bookingService.listMyBookings({ status: statusFilter });
      setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
      if (!preserveError) {
        setError('');
      }
    } catch (err) {
      if (!preserveError) {
        setError(extractErrorMessage(err, 'Unable to load your bookings.'));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadInitial = async () => {
      try {
        const data = await bookingService.listMyBookings({ status: activeTab });
        if (isMounted) {
          setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
          setError('');
        }
      } catch (err) {
        if (isMounted) {
          setError(extractErrorMessage(err, 'Unable to load your bookings.'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadInitial();
    return () => {
      isMounted = false;
    };
  }, [activeTab]);

  const handleTabChange = (nextTab) => {
    setIsLoading(true);
    setError('');
    setActiveTab(nextTab);
  };

  const handleConfirmCancel = async () => {
    if (!bookingToCancel) return;

    setIsCancelling(true);
    setError('');
    setSuccessMsg('');
    try {
      await bookingService.cancelBooking(bookingToCancel.id);
      setSuccessMsg(
        `Booking for "${bookingToCancel.resource?.name || 'resource'}" was cancelled successfully.`,
      );
      setBookingToCancel(null);
      setIsLoading(true);
      await refreshBookings(activeTab);
    } catch (err) {
      setBookingToCancel(null);
      setError(extractErrorMessage(err, 'Unable to cancel this booking.'));
      await refreshBookings(activeTab, { preserveError: true });
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">My Bookings</h1>
          <p className="page-subtitle">
            Track booking approval status and manage upcoming reservations.
          </p>
        </div>

        <Link to="/resources" className="btn btn-primary">
          Browse Resources
        </Link>
      </header>

      <div className="filter-tabs" role="tablist" aria-label="Filter bookings by status">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.value}
            className={`filter-tab ${activeTab === tab.value ? 'active' : ''}`}
            onClick={() => handleTabChange(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {successMsg && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <AlertBanner
            variant="success"
            message={successMsg}
            onClose={() => setSuccessMsg('')}
          />
        </div>
      )}

      {error && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <AlertBanner variant="error" message={error} onClose={() => setError('')} />
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner label="Loading booking history..." />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No Bookings Found"
          description={
            activeTab === 'all'
              ? 'You have not submitted any campus resource requests yet.'
              : `You have no bookings with status "${activeTab}".`
          }
          action={
            activeTab === 'all' ? (
              <Link to="/resources" className="btn btn-primary">
                Browse Resources
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => handleTabChange('all')}
              >
                Show All Bookings
              </button>
            )
          }
        />
      ) : (
        <div className="card table-card">
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Resource</th>
                  <th>Date</th>
                  <th>Time Slot</th>
                  <th>Purpose</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => {
                  const cancellable = isBookingCancellable(booking);
                  return (
                    <tr key={booking.id}>
                      <td>
                        <strong>{booking.resource?.name || 'Campus Resource'}</strong>
                      </td>
                      <td>{formatIstDate(booking.startTime)}</td>
                      <td>{formatIstTimeSlot(booking.startTime, booking.endTime)}</td>
                      <td className="purpose-cell">
                        <div>{booking.purpose}</div>
                        {booking.adminNote && (
                          <div className="form-helper" style={{ marginTop: '0.25rem' }}>
                            Admin note: {booking.adminNote}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={booking.status} />
                      </td>
                      <td>
                        {cancellable ? (
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            onClick={() => setBookingToCancel(booking)}
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="form-helper">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(bookingToCancel)}
        title="Cancel Booking Request"
        message={
          bookingToCancel
            ? `Are you sure you want to cancel your booking for ${bookingToCancel.resource?.name || 'this resource'} on ${formatIstDate(bookingToCancel.startTime)} (${formatIstTimeSlot(bookingToCancel.startTime, bookingToCancel.endTime)})?`
            : ''
        }
        confirmLabel="Cancel Booking"
        cancelLabel="Keep Booking"
        confirmVariant="danger"
        isBusy={isCancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setBookingToCancel(null)}
      />
    </div>
  );
}

export default MyBookingsPage;
