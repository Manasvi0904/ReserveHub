import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Download, X } from 'lucide-react';
import AlertBanner from '../components/common/AlertBanner.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { formatRoleLabel } from '../context/authContext.js';
import * as bookingService from '../services/bookingService.js';
import * as resourceService from '../services/resourceService.js';
import { formatIstDate, formatIstTimeSlot } from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './AdminPages.css';

const BOOKING_STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'completed', label: 'Completed' },
];

const formatResourceFilterWarning = (err) => {
  const detail = extractErrorMessage(err, '');
  return detail
    ? `Unable to load resource filter options (${detail}). You can still review all bookings.`
    : 'Unable to load resource filter options. You can still review all bookings.';
};

function AdminBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [resources, setResources] = useState([]);
  const [resourceFilterWarning, setResourceFilterWarning] = useState('');
  const [isRetryingResources, setIsRetryingResources] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [resourceFilter, setResourceFilter] = useState('all');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [detailBooking, setDetailBooking] = useState(null);
  const [reviewAction, setReviewAction] = useState(null);
  const [adminNote, setAdminNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const refreshBookings = useCallback(
    async (status, resourceId, startDate, endDate, { preserveError = false } = {}) => {
      if (startDate && endDate && startDate > endDate) {
        setError('Start date cannot be after end date.');
        setIsLoading(false);
        return;
      }

      try {
        const data = await bookingService.listAllBookings({
          status,
          resourceId,
          startDate,
          endDate,
        });
        setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
        if (!preserveError) {
          setError('');
        }
      } catch (err) {
        if (!preserveError) {
          setError(extractErrorMessage(err, 'Unable to load booking requests.'));
        }
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    let isMounted = true;
    resourceService
      .listResources()
      .then((data) => {
        if (isMounted) {
          setResources(Array.isArray(data?.resources) ? data.resources : []);
          setResourceFilterWarning('');
        }
      })
      .catch((err) => {
        if (isMounted) {
          setResourceFilterWarning(formatResourceFilterWarning(err));
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleRetryResources = async () => {
    setIsRetryingResources(true);
    try {
      const data = await resourceService.listResources();
      setResources(Array.isArray(data?.resources) ? data.resources : []);
      setResourceFilterWarning('');
    } catch (err) {
      setResourceFilterWarning(formatResourceFilterWarning(err));
    } finally {
      setIsRetryingResources(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    const loadInitial = async () => {
      if (startDateFilter && endDateFilter && startDateFilter > endDateFilter) {
        if (isMounted) {
          setError('Start date cannot be after end date.');
          setIsLoading(false);
        }
        return;
      }

      try {
        const data = await bookingService.listAllBookings({
          status: statusFilter,
          resourceId: resourceFilter,
          startDate: startDateFilter,
          endDate: endDateFilter,
        });
        if (isMounted) {
          setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
          setError('');
        }
      } catch (err) {
        if (isMounted) {
          setError(extractErrorMessage(err, 'Unable to load booking requests.'));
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
  }, [statusFilter, resourceFilter, startDateFilter, endDateFilter]);

  useEffect(() => {
    if (!detailBooking) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setDetailBooking(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [detailBooking]);

  const handleExportCsv = async () => {
    if (startDateFilter && endDateFilter && startDateFilter > endDateFilter) {
      setError('Start date cannot be after end date.');
      return;
    }

    setIsExporting(true);
    setError('');
    setSuccessMsg('');
    try {
      const { blob, filename } = await bookingService.exportBookingsCsv({
        status: statusFilter,
        resourceId: resourceFilter,
        startDate: startDateFilter,
        endDate: endDateFilter,
      });

      const downloadUrl = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to export bookings CSV right now.'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleConfirmReview = async () => {
    if (!reviewAction) return;

    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      if (reviewAction.type === 'approve') {
        await bookingService.approveBooking(reviewAction.booking.id, adminNote);
        setSuccessMsg(
          `Approved booking for ${reviewAction.booking.resource?.name || 'resource'} (${formatIstDate(reviewAction.booking.startTime)}).`,
        );
      } else {
        await bookingService.rejectBooking(reviewAction.booking.id, adminNote);
        setSuccessMsg(
          `Rejected booking for ${reviewAction.booking.resource?.name || 'resource'}.`,
        );
      }

      setReviewAction(null);
      setAdminNote('');
      setIsLoading(true);
      await refreshBookings(statusFilter, resourceFilter, startDateFilter, endDateFilter);
    } catch (err) {
      setReviewAction(null);
      setAdminNote('');
      setError(extractErrorMessage(err, 'Unable to update booking status.'));
      await refreshBookings(statusFilter, resourceFilter, startDateFilter, endDateFilter, {
        preserveError: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Review Bookings</h1>
          <p className="page-subtitle">
            Approve or reject pending campus reservation requests in Asia/Kolkata IST.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleExportCsv}
          disabled={isExporting}
        >
          <Download size={17} aria-hidden="true" />
          <span>{isExporting ? 'Exporting CSV...' : 'Export CSV'}</span>
        </button>
      </header>

      <div className="admin-toolbar">
        <div>
          <label htmlFor="admin-booking-status" className="sr-only">
            Filter by booking status
          </label>
          <select
            id="admin-booking-status"
            className="form-select admin-toolbar-select"
            value={statusFilter}
            onChange={(e) => {
              setIsLoading(true);
              setError('');
              setStatusFilter(e.target.value);
            }}
          >
            {BOOKING_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="admin-booking-resource" className="sr-only">
            Filter by resource
          </label>
          <select
            id="admin-booking-resource"
            className="form-select admin-toolbar-select"
            value={resourceFilter}
            onChange={(e) => {
              setIsLoading(true);
              setError('');
              setResourceFilter(e.target.value);
            }}
          >
            <option value="all">All Resources</option>
            {resources.map((res) => (
              <option key={res.id} value={res.id}>
                {res.name}
              </option>
            ))}
          </select>
        </div>

        <div className="admin-toolbar-date-group">
          <label htmlFor="admin-booking-start-date" className="admin-toolbar-date-label">
            From
          </label>
          <input
            id="admin-booking-start-date"
            type="date"
            className="form-input admin-toolbar-date"
            value={startDateFilter}
            onChange={(e) => {
              setIsLoading(true);
              setError('');
              setStartDateFilter(e.target.value);
            }}
          />
        </div>

        <div className="admin-toolbar-date-group">
          <label htmlFor="admin-booking-end-date" className="admin-toolbar-date-label">
            To
          </label>
          <input
            id="admin-booking-end-date"
            type="date"
            className="form-input admin-toolbar-date"
            value={endDateFilter}
            onChange={(e) => {
              setIsLoading(true);
              setError('');
              setEndDateFilter(e.target.value);
            }}
          />
        </div>

        {(startDateFilter || endDateFilter) && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setIsLoading(true);
              setError('');
              setStartDateFilter('');
              setEndDateFilter('');
            }}
          >
            Clear Dates
          </button>
        )}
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

      {resourceFilterWarning && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <AlertBanner
            variant="warning"
            message={
              <div className="admin-inline-alert-content">
                <span>{resourceFilterWarning}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRetryResources}
                  disabled={isRetryingResources}
                >
                  {isRetryingResources ? 'Retrying...' : 'Retry'}
                </button>
              </div>
            }
            onClose={() => setResourceFilterWarning('')}
          />
        </div>
      )}

      {error && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <AlertBanner variant="error" message={error} onClose={() => setError('')} />
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner label="Loading booking requests..." />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No Matching Bookings"
          description="No reservations match your selected filters."
          action={
            (statusFilter !== 'all' ||
              resourceFilter !== 'all' ||
              startDateFilter ||
              endDateFilter) && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setIsLoading(true);
                  setError('');
                  setStatusFilter('all');
                  setResourceFilter('all');
                  setStartDateFilter('');
                  setEndDateFilter('');
                }}
              >
                Clear Filters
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
                  <th>Requester</th>
                  <th>Role</th>
                  <th>Date</th>
                  <th>Time Slot</th>
                  <th>Purpose</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.resource?.name || 'Campus Resource'}</strong>
                    </td>
                    <td>{item.user?.name || 'User'}</td>
                    <td>{formatRoleLabel(item.user?.role)}</td>
                    <td>{formatIstDate(item.startTime)}</td>
                    <td>{formatIstTimeSlot(item.startTime, item.endTime)}</td>
                    <td className="purpose-cell">{item.purpose}</td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td>
                      <div className="action-btn-group">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setDetailBooking(item)}
                        >
                          View
                        </button>
                        {item.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setAdminNote('');
                                setReviewAction({ type: 'approve', booking: item });
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => {
                                setAdminNote('');
                                setReviewAction({ type: 'reject', booking: item });
                              }}
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {detailBooking && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-detail-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDetailBooking(null);
            }
          }}
        >
          <div className="modal-card modal-card-wide">
            <div className="modal-header">
              <h3 id="booking-detail-title" className="modal-title">
                Booking Request Details
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setDetailBooking(null)}
                aria-label="Close booking details"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="detail-grid">
              <div className="detail-row">
                <span className="detail-key">Resource</span>
                <span className="detail-val">
                  {detailBooking.resource?.name || 'Campus Resource'}
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Requester</span>
                <span className="detail-val">
                  {detailBooking.user?.name || 'User'} ({formatRoleLabel(detailBooking.user?.role)})
                </span>
              </div>
              {detailBooking.user?.email && (
                <div className="detail-row">
                  <span className="detail-key">Email</span>
                  <span className="detail-val">{detailBooking.user.email}</span>
                </div>
              )}
              {detailBooking.user?.department && (
                <div className="detail-row">
                  <span className="detail-key">Department</span>
                  <span className="detail-val">
                    {detailBooking.user.department}
                    {detailBooking.user.clubName ? ` (${detailBooking.user.clubName})` : ''}
                  </span>
                </div>
              )}
              <div className="detail-row">
                <span className="detail-key">Date (IST)</span>
                <span className="detail-val">{formatIstDate(detailBooking.startTime)}</span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Time Slot</span>
                <span className="detail-val">
                  {formatIstTimeSlot(detailBooking.startTime, detailBooking.endTime)}
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Purpose</span>
                <span className="detail-val">{detailBooking.purpose}</span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Status</span>
                <span className="detail-val">
                  <StatusBadge status={detailBooking.status} />
                </span>
              </div>
              {detailBooking.reviewedAt && (
                <div className="detail-row">
                  <span className="detail-key">Reviewed On</span>
                  <span className="detail-val">
                    {formatIstDate(detailBooking.reviewedAt)}
                    {detailBooking.reviewer?.name ? ` by ${detailBooking.reviewer.name}` : ''}
                  </span>
                </div>
              )}
              {detailBooking.adminNote && (
                <div className="detail-row">
                  <span className="detail-key">Admin Note</span>
                  <span className="detail-val">{detailBooking.adminNote}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(reviewAction)}
        title={
          reviewAction?.type === 'approve'
            ? 'Approve Booking Request'
            : 'Reject Booking Request'
        }
        message={
          reviewAction?.type === 'approve'
            ? `Approve ${reviewAction.booking.user?.name || 'this user'}'s reservation for ${reviewAction.booking.resource?.name || 'the resource'} on ${formatIstDate(reviewAction.booking.startTime)} (${formatIstTimeSlot(reviewAction.booking.startTime, reviewAction.booking.endTime)})?`
            : `Reject ${reviewAction?.booking?.user?.name || 'this user'}'s reservation for ${reviewAction?.booking?.resource?.name || 'the resource'} on ${formatIstDate(reviewAction?.booking?.startTime)} (${formatIstTimeSlot(reviewAction?.booking?.startTime, reviewAction?.booking?.endTime)})?`
        }
        confirmLabel={
          reviewAction?.type === 'approve' ? 'Approve Booking' : 'Reject Booking'
        }
        cancelLabel="Cancel"
        confirmVariant={reviewAction?.type === 'approve' ? 'primary' : 'danger'}
        isBusy={isSubmitting}
        onConfirm={handleConfirmReview}
        onCancel={() => {
          setReviewAction(null);
          setAdminNote('');
        }}
      >
        <div className="form-group">
          <label htmlFor="admin-booking-note" className="form-label">
            Admin Note (Optional)
          </label>
          <textarea
            id="admin-booking-note"
            className="form-textarea"
            rows={3}
            maxLength={500}
            placeholder="Optional note visible on the reservation record..."
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

export default AdminBookingsPage;
