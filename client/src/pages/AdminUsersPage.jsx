import { useCallback, useEffect, useState } from 'react';
import { Users, X } from 'lucide-react';
import AlertBanner from '../components/common/AlertBanner.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { formatRoleLabel } from '../context/authContext.js';
import * as adminUserService from '../services/adminUserService.js';
import { formatIstDate } from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './AdminPages.css';

function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [detailUser, setDetailUser] = useState(null);
  const [reviewAction, setReviewAction] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const refreshUsers = useCallback(async (approvalStatus, role, { preserveError = false } = {}) => {
    try {
      const data = await adminUserService.listManagedUsers({ approvalStatus, role });
      setUsers(Array.isArray(data?.users) ? data.users : []);
      if (!preserveError) {
        setError('');
      }
    } catch (err) {
      if (!preserveError) {
        setError(extractErrorMessage(err, 'Unable to load managed user accounts.'));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadInitial = async () => {
      try {
        const data = await adminUserService.listManagedUsers({
          approvalStatus: statusFilter,
          role: roleFilter,
        });
        if (isMounted) {
          setUsers(Array.isArray(data?.users) ? data.users : []);
          setError('');
        }
      } catch (err) {
        if (isMounted) {
          setError(extractErrorMessage(err, 'Unable to load managed user accounts.'));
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
  }, [statusFilter, roleFilter]);

  useEffect(() => {
    if (!detailUser) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setDetailUser(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [detailUser]);

  const handleStatusChange = (nextStatus) => {
    setIsLoading(true);
    setError('');
    setStatusFilter(nextStatus);
  };

  const handleRoleChange = (nextRole) => {
    setIsLoading(true);
    setError('');
    setRoleFilter(nextRole);
  };

  const handleOpenDetail = async (userRecord) => {
    setDetailUser(userRecord);
    try {
      const data = await adminUserService.getManagedUserById(userRecord.id);
      if (data?.user) {
        setDetailUser(data.user);
      }
    } catch {
      // Keep row record visible if refresh fails silently
    }
  };

  const handleConfirmReview = async () => {
    if (!reviewAction) return;

    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      if (reviewAction.type === 'approve') {
        await adminUserService.approveUser(reviewAction.user.id);
        setSuccessMsg(`${reviewAction.user.name} has been approved for system access.`);
      } else {
        await adminUserService.rejectUser(reviewAction.user.id, rejectionReason);
        setSuccessMsg(`${reviewAction.user.name} registration was rejected.`);
      }

      setReviewAction(null);
      setRejectionReason('');
      setIsLoading(true);
      await refreshUsers(statusFilter, roleFilter);
    } catch (err) {
      setReviewAction(null);
      setRejectionReason('');
      setError(extractErrorMessage(err, 'Unable to complete account review.'));
      await refreshUsers(statusFilter, roleFilter, { preserveError: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">User Approval Management</h1>
          <p className="page-subtitle">
            Review institutional faculty and club head registrations before granting login access.
          </p>
        </div>
      </header>

      <div className="admin-toolbar">
        <div>
          <label htmlFor="admin-user-status" className="sr-only">
            Filter by approval status
          </label>
          <select
            id="admin-user-status"
            className="form-select admin-toolbar-select"
            value={statusFilter}
            onChange={(e) => handleStatusChange(e.target.value)}
          >
            <option value="all">All Approval Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div>
          <label htmlFor="admin-user-role" className="sr-only">
            Filter by role
          </label>
          <select
            id="admin-user-role"
            className="form-select admin-toolbar-select"
            value={roleFilter}
            onChange={(e) => handleRoleChange(e.target.value)}
          >
            <option value="all">All Roles</option>
            <option value="faculty">Faculty</option>
            <option value="club_head">Club Head</option>
          </select>
        </div>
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
        <LoadingSpinner label="Loading user registrations..." />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No Matching Accounts"
          description="No faculty or club head accounts match the selected filters."
          action={
            (statusFilter !== 'all' || roleFilter !== 'all') && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setIsLoading(true);
                  setStatusFilter('all');
                  setRoleFilter('all');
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
                  <th>Name</th>
                  <th>Email</th>
                  <th>Institutional ID</th>
                  <th>Role</th>
                  <th>Department</th>
                  <th>Club Name</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((record) => (
                  <tr key={record.id}>
                    <td>
                      <strong>{record.name}</strong>
                    </td>
                    <td>{record.email}</td>
                    <td>{record.institutionalId || '—'}</td>
                    <td>{formatRoleLabel(record.role)}</td>
                    <td>{record.department || '—'}</td>
                    <td>{record.clubName || '—'}</td>
                    <td>
                      <StatusBadge status={record.approvalStatus} />
                    </td>
                    <td>
                      <div className="action-btn-group">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOpenDetail(record)}
                        >
                          View
                        </button>
                        {record.approvalStatus === 'pending' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                setReviewAction({ type: 'approve', user: record })
                              }
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => {
                                setRejectionReason('');
                                setReviewAction({ type: 'reject', user: record });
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

      {detailUser && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-detail-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDetailUser(null);
            }
          }}
        >
          <div className="modal-card modal-card-wide">
            <div className="modal-header">
              <h3 id="user-detail-title" className="modal-title">
                User Account Details
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setDetailUser(null)}
                aria-label="Close user details"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="detail-grid">
              <div className="detail-row">
                <span className="detail-key">Name</span>
                <span className="detail-val">{detailUser.name}</span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Email</span>
                <span className="detail-val">{detailUser.email}</span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Role</span>
                <span className="detail-val">{formatRoleLabel(detailUser.role)}</span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Institutional ID</span>
                <span className="detail-val">{detailUser.institutionalId || '—'}</span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Department</span>
                <span className="detail-val">{detailUser.department || '—'}</span>
              </div>
              {detailUser.clubName && (
                <div className="detail-row">
                  <span className="detail-key">Club Name</span>
                  <span className="detail-val">{detailUser.clubName}</span>
                </div>
              )}
              <div className="detail-row">
                <span className="detail-key">Approval Status</span>
                <span className="detail-val">
                  <StatusBadge status={detailUser.approvalStatus} />
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-key">Registered On</span>
                <span className="detail-val">{formatIstDate(detailUser.createdAt)}</span>
              </div>
              {detailUser.reviewedAt && (
                <div className="detail-row">
                  <span className="detail-key">Reviewed On</span>
                  <span className="detail-val">{formatIstDate(detailUser.reviewedAt)}</span>
                </div>
              )}
              {detailUser.rejectionReason && (
                <div className="detail-row">
                  <span className="detail-key">Rejection Reason</span>
                  <span className="detail-val">{detailUser.rejectionReason}</span>
                </div>
              )}
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDetailUser(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(reviewAction)}
        title={
          reviewAction?.type === 'approve'
            ? 'Approve User Account'
            : 'Reject User Account'
        }
        message={
          reviewAction?.type === 'approve'
            ? `Approve ${reviewAction.user.name} (${reviewAction.user.email}) so they can sign in and request campus resources?`
            : `Reject ${reviewAction?.user?.name}'s registration (${reviewAction?.user?.email})? They will not be permitted to log in.`
        }
        confirmLabel={
          reviewAction?.type === 'approve' ? 'Approve Account' : 'Reject Account'
        }
        cancelLabel="Cancel"
        confirmVariant={reviewAction?.type === 'approve' ? 'primary' : 'danger'}
        isBusy={isSubmitting}
        onConfirm={handleConfirmReview}
        onCancel={() => {
          setReviewAction(null);
          setRejectionReason('');
        }}
      >
        {reviewAction?.type === 'reject' && (
          <div className="form-group">
            <label htmlFor="reject-user-reason" className="form-label">
              Rejection Reason (Optional)
            </label>
            <textarea
              id="reject-user-reason"
              className="form-textarea"
              rows={3}
              maxLength={500}
              placeholder="Optional explanation for rejecting this registration..."
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
            />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export default AdminUsersPage;
